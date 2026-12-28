'use server';
import { assertFresh, formStamp, STAMP } from '@/lib/stale';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { otherEyes } from '@/lib/approve-alone';
import { str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { fetchAll } from '@/lib/fetch-all';
import { taxCheck, similarity } from '@/lib/vendors';
import { SOURCE, directoryConnected, directoryCountry, firmId, lookUp, readDirectory, sendFirm, syncTradeArtery, toRow } from '@/lib/tradeartery';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

export async function saveVendor(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id');
  const row: any = { name: str(f, 'name'), vendor_type: str(f, 'vendor_type') ?? 'supplier', tax_no: str(f, 'tax_no'), country: str(f, 'country'), city: str(f, 'city'), email: str(f, 'email'), phone: str(f, 'phone'), contact_name: str(f, 'contact_name'), payment_terms: str(f, 'payment_terms'), approved_until: str(f, 'approved_until'), notes: str(f, 'notes'), category_codes: (str(f, 'category_codes') ?? '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean), ...(id ? {} : { website: str(f, 'website'), materials: str(f, 'materials') }) };
  if (!row.name) fail(tx('Legal name is required.'));
  const tc = taxCheck(row.country, row.tax_no); if (tc) fail(tc);
  if (!id && str(f, 'force') !== '1') {
    const [{ data: own }, { data: same }] = await Promise.all([
      fetchAll<{ id: string; name: string; tax_no: string | null }>(() => supabase.from('vendors').select('id, name, tax_no').not('status', 'in', '(merged,candidate)')),
      supabase.from('vendors').select('id, name, tax_no').eq('status', 'candidate').ilike('name', row.name).limit(1),
    ]);
    const all = [...(own ?? []), ...(same ?? [])];
    const dup = all.find((v) => (row.tax_no && v.tax_no === row.tax_no) || similarity(v.name, row.name) >= 0.88);
    if (dup) fail(tx('A similar record exists: "{name}"{a}. If it is the same company use it; if not, tick the "add anyway" box.', { name: dup.name, a: dup.tax_no ? ` (${dup.tax_no})` : '' }));
  }
  const shared = !id && directoryConnected();
  if (shared) {
    if (!row.category_codes.length || !row.country || !row.city) fail(tx('Category, country and city are required: the firm is added to TradeArtery.'));
    if (!directoryCountry(row.country)) fail(tx('The country was not recognised. Write its name or its two-letter code, e.g. TR.'));
    if (row.website && !/^https?:\/\//i.test(row.website)) row.website = `https://${row.website}`;
    let dir; try { dir = await readDirectory(true); } catch (e: any) { fail(e.message); }
    const same = str(f, 'force') === '1' ? undefined : lookUp(dir!.firms, row.name, 1).find((x) => x.same >= 0.88)?.firm;
    if (same) fail(tx('TradeArtery already has "{name}" ({city}). Choose it from the list above; if it is another company, tick the "add anyway" box.', { name: same.name, city: same.city || same.country }));
    const taken = new Set([...dir!.firms.map((x) => x.id), ...Object.keys(dir!.moved)]), base = firmId(row.name);
    let n = 1; while (taken.has(n > 1 ? `${base}-${n}` : base)) n++;
    Object.assign(row, { source: SOURCE, source_id: n > 1 ? `${base}-${n}` : base });
  }
  if (id) await assertFresh(f, () => formStamp(supabase, 'vendors', id, STAMP.vendors));
  const { data, error } = id ? await supabase.from('vendors').update(row).eq('id', id).select('id').single() : await supabase.from('vendors').insert(row).select('id').single();
  if (error) fail(error.message.includes('duplicate') ? tx('A vendor with this tax number already exists.') : error.message);
  await audit(supabase, user, id ? 'vendor_update' : 'create_vendor', row.name);
  revalidatePath('/app/vendors');
  const card = `/app/vendors/${data!.id}`;
  if (!shared) redirect(card);
  // Saved here first, so nothing reaches the public site that the database would refuse. An unsent firm goes with the next sync.
  let sent = await sendFirm(row.source_id, row);
  for (let n = 2; sent === 'taken' && n < 6; n++) {
    const next = `${firmId(row.name)}-${Date.now().toString(36)}${n}`;
    const moved = await supabase.from('vendors').update({ source_id: next }).eq('id', data!.id);
    if (moved.error) break;
    sent = await sendFirm(next, row);
  }
  ok(sent === 'sent' ? tx('Saved and added to TradeArtery. It appears there in a few minutes.') : tx('Saved. TradeArtery could not be reached; “Sync from TradeArtery” on the vendor list sends the firm.'), card);
}
/** A firm of the directory that is not in ImeceOS yet (added there since the last sync) is brought over; then its card opens. */
export async function takeFirm(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'firm') ?? '';
  const find = () => supabase.from('vendors').select('id').eq('source', SOURCE).eq('source_id', id).maybeSingle();
  let { data: own } = await find();
  if (!own) {
    let firm; try { firm = (await readDirectory()).firms.find((x) => x.id === id); } catch (e: any) { fail(e.message); }
    if (!firm) fail(tx('Record not found, or you are not allowed to see it.'));
    const { data, error } = await supabase.from('vendors').insert({ ...toRow(firm!), status: 'candidate' }).select('id').single();
    if (error) fail(error.message);
    own = data;
    await audit(supabase, user, 'create_vendor', firm!.name);
    revalidatePath('/app/vendors');
  }
  redirect(`/app/vendors/${own!.id}`);
}
export async function changeVendorStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const st = str(f, 'status')!;
  if (st !== 'active' && !str(f, 'reason')) fail(tx('Select a reason for the status change.'));
  const { error } = await supabase.from('vendors').update({ status: st, status_reason: st === 'active' ? null : str(f, 'reason'), status_date: todayIst() }).eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  await audit(supabase, user, 'vendor_status', str(f, 'id') ?? '', { status: st, reason: str(f, 'reason') });
  revalidatePath(`/app/vendors/${str(f, 'id')}`); revalidatePath('/app/vendors');
}
export async function requestMerge(f: FormData) {
  const { supabase } = await requireActive();
  // the buttons send the record itself, the form below the list a name or a tax number
  const find = async (name: string): Promise<string | null> => {
    const id = str(f, `${name}_id`), text = str(f, name)?.trim(); if (id || !text) return id ?? null;
    const [n, t] = await Promise.all([supabase.from('vendors').select('id').eq('name', text).not('status', 'in', '(merged,candidate)').limit(2), supabase.from('vendors').select('id').eq('tax_no', text).not('status', 'in', '(merged,candidate)').limit(2)]);
    const hits = n.data?.length ? n.data : t.data ?? [];
    if (!hits.length) fail(tx('No vendor found for “{t}”.', { t: text }));
    if (hits.length > 1) fail(tx('Several vendors are called “{t}”. Write the tax number, or use the arrow in the list.', { t: text }));
    return hits[0].id;
  };
  const [from, to] = await Promise.all([find('from'), find('to')]);
  if (!from || !to || from === to) fail(tx('Select two different records to merge.'));
  const { error } = await supabase.from('vendor_merges').insert({ from_id: from, to_id: to, reason: str(f, 'reason') ?? tx('Duplicate record') });
  if (error) fail(error.message);
  revalidatePath('/app/vendors/duplicates');
}
/** Merge: all records linked to the old identity move to the new one, the old record becomes "merged" and redirects. The requester cannot approve. */
export async function decideMerge(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'id')!;
  const { data: m } = await supabase.from('vendor_merges').select('*').eq('id', id).single();
  if (!m || m.status !== 'requested') fail(tx('Request not found.'));
  if (str(f, 'to') === 'rejected') { await supabase.from('vendor_merges').update({ status: 'rejected', decided_by: user.id, decided_at: new Date().toISOString() }).eq('id', id); revalidatePath('/app/vendors/duplicates'); return; }
  if (profile.role !== 'admin') await otherEyes(supabase, user.id, [m!.requested_by], 'procurement.vendors.change', tx('Separation of duties: the person who requested the merge cannot approve it.'));
  const moved: Record<string, number> = {};
  for (const t of ['po', 'invoices', 'inventory_items', 'equipment', 'timesheets', 'ncr', 'hse_events', 'shipments', 'stock_docs', 'vendor_ratings']) {
    const { data } = await supabase.from(t).update({ vendor_id: m!.to_id }).eq('vendor_id', m!.from_id).select('id');
    moved[t] = data?.length ?? 0;
  }
  const { data: rv } = await supabase.from('rfq_vendors_r').select('rfq_id').eq('vendor_id', m!.from_id);
  for (const r of rv ?? []) {
    const { data: ex } = await supabase.from('rfq_vendors_r').select('rfq_id').eq('rfq_id', r.rfq_id).eq('vendor_id', m!.to_id).maybeSingle();
    if (!ex) await supabase.from('rfq_vendors').update({ vendor_id: m!.to_id }).eq('rfq_id', r.rfq_id).eq('vendor_id', m!.from_id);
  }
  const q = await supabase.from('rfq_quotes').update({ vendor_id: m!.to_id }).eq('vendor_id', m!.from_id);
  if (q.error) fail(tx('The merge was left incomplete: {message}', { message: q.error.message }));
  moved.rfq_vendors = rv?.length ?? 0;
  const closed = await supabase.from('vendors').update({ status: 'merged', merged_into: m!.to_id, status_reason: tx('Duplicate record'), status_date: todayIst() }).eq('id', m!.from_id);
  if (closed.error) fail(tx('The merge was left incomplete: {message}', { message: closed.error.message }));
  await supabase.from('vendor_merges').update({ status: 'done', decided_by: user.id, decided_at: new Date().toISOString(), moved }).eq('id', id);
  await audit(supabase, user, 'vendor_merge', id, moved);
  revalidatePath('/app/vendors/duplicates'); revalidatePath('/app/vendors');
}

/** Sync with the TradeArtery directory. Write access is limited by database rules (RLS). */
export async function syncDirectory() {
  const { supabase, user } = await requireActive();
  const { data: org, error } = await supabase.rpc('current_org');
  if (error || !org) fail(tx('Organisation not found.'));
  let r;
  try { r = await syncTradeArtery(supabase, org as string); } catch (e: any) { fail(e.message); }
  await audit(supabase, user, 'vendor_sync', 'tradeartery', r);
  revalidatePath('/app/vendors');
  redirect(`/app/vendors?sync=${r!.added}.${r!.updated + r!.linked}.${r!.failed}`);
}
