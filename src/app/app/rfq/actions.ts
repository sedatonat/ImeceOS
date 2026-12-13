'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { requirePrice } from '@/lib/price';
import { tx } from '@/lib/tx';

const path = (id: string, tab?: string) => `/app/rfq/${id}${tab ? '?sekme=' + tab : ''}`;

/** RFQ from an approved MR: items are copied with remaining quantities awaiting order, vendors are suggested by category. */
export async function createRfqFromMr(f: FormData) {
  const { supabase, user } = await requireActive();
  const mr_id = str(f, 'mr_id');
  const { data: mr } = await supabase.from('mr').select('title, status, project_id, category_code').eq('id', mr_id).single();
  if (mr?.status !== 'approved') fail(tx('An RFQ can only be opened from an approved requisition.'));
  const { data: rfq, error } = await supabase.from('rfq').insert({ mr_id, title: mr.title, project_id: mr.project_id, category_code: mr.category_code, buyer: user.id }).select('id, number').single();
  if (error) fail(error.message);
  const { data: lines } = await supabase.from('v_mr_lines').select('id, item_no, description, qty, unit, ordered_qty, deleted').eq('mr_id', mr_id);
  const rows = (lines ?? []).filter((l: any) => !l.deleted && Number(l.qty) > Number(l.ordered_qty)).map((l: any) => ({ rfq_id: rfq.id, mr_line_id: l.id, item_no: l.item_no, description: l.description, qty: Number(l.qty) - Number(l.ordered_qty), unit: l.unit }));
  if (rows.length) await supabase.from('rfq_lines').insert(rows);
  await audit(supabase, user, 'create_rfq', rfq.number, { lines: rows.length });
  redirect(path(rfq.id, 'teklifci'));
}

export async function createRfq(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data, error } = await supabase.from('rfq').insert({ title: str(f, 'title'), due_date: str(f, 'due_date'), project_id: str(f, 'project_id'), category_code: str(f, 'category_code'), buyer: user.id }).select('id, number').single();
  if (error) fail(error.message);
  await audit(supabase, user, 'create_rfq', data.number);
  redirect(path(data.id));
}

export async function updateRfq(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data: r } = await supabase.from('rfq_r').select('status').eq('id', id).single();
  const locked = r?.status !== 'open';
  const patch: any = { title: str(f, 'title'), rfq_type: str(f, 'rfq_type'), category_code: str(f, 'category_code'), eval_criteria: str(f, 'eval_criteria'), budget: num(f, 'budget'), buyer: str(f, 'buyer') };
  if (!locked) { patch.due_date = str(f, 'due_date'); patch.qa_deadline = str(f, 'qa_deadline'); }
  const { error } = await supabase.from('rfq').update(patch).eq('id', id);
  if (error) fail(error.message);
  revalidatePath(path(id));
}

/** Bulk bidder add: all selected vendors (from the category suggestion). */
export async function inviteMany(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const ids = f.getAll('vendor_id').map(String).filter(Boolean);
  if (!ids.length) fail(tx('Select a vendor.'));
  const { data: v } = await supabase.from('vendors').select('id, status').in('id', ids);
  const bad = (v ?? []).filter((x) => x.status !== 'active');
  if (bad.length) fail(tx('An inactive or blacklisted vendor cannot be invited.'));
  const { error } = await supabase.from('rfq_vendors').upsert(ids.map((vendor_id) => ({ rfq_id, vendor_id })), { onConflict: 'rfq_id,vendor_id', ignoreDuplicates: true });
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_invite', rfq_id, { count: ids.length });
  revalidatePath(path(rfq_id));
}
export async function setBidderPassive(f: FormData) {
  const { supabase } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const on = str(f, 'on') === '1';
  // When undone the quote is kept and "participation" is not asked again
  // Whether a quote exists is read from the quotes themselves, so it does not depend on the right to see prices.
  const { count } = await supabase.from('rfq_quotes').select('id', { count: 'exact', head: true }).eq('rfq_id', rfq_id).eq('vendor_id', str(f, 'vendor_id')!);
  await supabase.from('rfq_vendors').update({ status: on ? 'declined' : (count ?? 0) > 0 ? 'quoted' : 'invited', passive_at: on ? new Date().toISOString() : null }).eq('rfq_id', rfq_id).eq('vendor_id', str(f, 'vendor_id'));
  revalidatePath(path(rfq_id));
}

export async function addRfqLine(f: FormData) {
  const { supabase } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const { data: last } = await supabase.from('rfq_lines').select('item_no').eq('rfq_id', rfq_id).order('item_no', { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from('rfq_lines').insert({ rfq_id, item_no: num(f, 'item_no') ?? Math.floor(Number(last?.item_no ?? 0)) + 1, description: str(f, 'description'), qty: num(f, 'qty'), unit: str(f, 'unit') ?? 'EA' });
  if (error) fail(error.message);
  revalidatePath(path(rfq_id, 'kalem'));
}

/** Quote entry: all item prices of one vendor in a single form; with a round number. */
export async function saveQuotes(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!, vendor_id = str(f, 'vendor_id')!, round = num(f, 'round') ?? 1;
  const [{ data: bidder }, { data: rq }] = await Promise.all([supabase.from('rfq_vendors_r').select('tech_result').eq('rfq_id', rfq_id).eq('vendor_id', vendor_id).single(), supabase.from('rfq_r').select('tbe_required').eq('id', rfq_id).single()]);
  if (bidder?.tech_result === 'rejected') fail(tx('No price can be entered for a vendor rejected in technical evaluation.'));
  if (rq?.tbe_required && (!bidder?.tech_result || bidder.tech_result === 'pending')) fail(tx('Technical evaluation is required for this RFQ: no price can be entered for a vendor whose evaluation is not complete. (Technical tab → enter the result; the rule can be switched off on the RFQ main tab.)'));
  const { data: lines } = await supabase.from('rfq_lines').select('id').eq('rfq_id', rfq_id);
  // Telling a 0 price from "no quote": blank = no quote; 0 is accepted only when "free of charge" is ticked
  for (const l of lines ?? []) { const v = num(f, 'p_' + l.id); if (v === 0 && f.get('free_' + l.id) !== 'on') fail(tx('Unit price was entered as 0. Leave it blank if there is no quote; if it really is free, tick the "free of charge" box on the line.')); if (v !== null && v < 0) fail(tx('Unit price cannot be negative.')); }
  const rows = (lines ?? []).map((l) => ({ rfq_id, rfq_line_id: l.id, vendor_id, round, unit_price: num(f, 'p_' + l.id), currency: str(f, 'currency') ?? 'TRY', lead_days: num(f, 'lead_days'), compliant: f.get('nc_' + l.id) !== 'on', remarks: str(f, 'r_' + l.id) })).filter((r) => r.unit_price !== null);
  if (!rows.length) fail(tx('Enter at least one item price.'));
  const { error } = await supabase.from('rfq_quotes').upsert(rows, { onConflict: 'rfq_line_id,vendor_id,round' });
  if (error) fail(error.message);
  // Quote total = Σ quantity × unit price (last round per item). The database writes it when rfq_quotes changes (0053);
  // it is not written here so the two calculations cannot diverge (the sum of unit prices used to be written).
  const { error: totalError } = await supabase.from('rfq_vendors').update({ status: 'quoted', currency: str(f, 'currency') ?? 'TRY', lead_days: num(f, 'lead_days'), payment_terms: str(f, 'payment_terms'), validity_date: str(f, 'validity_date'), delivery_terms: str(f, 'delivery_terms') }).eq('rfq_id', rfq_id).eq('vendor_id', vendor_id);
  if (totalError) fail(totalError.message);
  await audit(supabase, user, 'rfq_quote', rfq_id, { vendor_id, round, lines: rows.length });
  revalidatePath(path(rfq_id, 'teklif'));
}

export async function saveTech(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const r = str(f, 'tech_result');
  if (r === 'rejected' && !str(f, 'tech_notes')) fail(tx('Write a reason for a technical rejection.'));
  await supabase.from('rfq_vendors').update({ tech_result: r, tech_notes: str(f, 'tech_notes') }).eq('rfq_id', rfq_id).eq('vendor_id', str(f, 'vendor_id'));
  await audit(supabase, user, 'rfq_tech', rfq_id, { vendor: str(f, 'vendor_id'), r });
  revalidatePath(path(rfq_id, 'teknik'));
}

/** Award: per item (split awards supported). The "lowest" shortcut gives each item to the lowest acceptable quote. */
export async function saveAwards(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const { data: lines } = await supabase.from('rfq_lines').select('id, qty').eq('rfq_id', rfq_id);
  const { data: quotes } = await supabase.from('rfq_quotes').select('rfq_line_id, vendor_id, unit_price, compliant, round').eq('rfq_id', rfq_id);
  const { data: bidders } = await supabase.from('rfq_vendors_r').select('vendor_id, tech_result, status').eq('rfq_id', rfq_id);
  const okV = new Set((bidders ?? []).filter((b) => b.tech_result !== 'rejected' && b.status !== 'declined').map((b) => b.vendor_id));
  const rows: any[] = [];
  for (const l of lines ?? []) {
    if (str(f, 'mode') === 'lowest') {
      const best = (quotes ?? []).filter((q) => q.rfq_line_id === l.id && q.compliant && okV.has(q.vendor_id) && q.unit_price !== null).sort((a, b) => Number(a.unit_price) - Number(b.unit_price))[0];
      if (best) rows.push({ rfq_line_id: l.id, vendor_id: best.vendor_id, qty: l.qty });
    } else {
      for (const k of f.keys()) if (k.startsWith(`a_${l.id}_`)) { const q = num(f, k); if (q) rows.push({ rfq_line_id: l.id, vendor_id: k.split('_')[2], qty: q }); }
      const sum = rows.filter((r) => r.rfq_line_id === l.id).reduce((a, r) => a + r.qty, 0);
      if (sum > Number(l.qty) + 1e-9) fail(tx('The award total of an item exceeds the RFQ quantity.'));
    }
  }
  await supabase.from('rfq_awards').delete().in('rfq_line_id', (lines ?? []).map((l) => l.id));
  if (rows.length) { const { error } = await supabase.from('rfq_awards').insert(rows); if (error) fail(error.message); }
  await supabase.from('rfq').update({ status: rows.length ? 'awarded' : 'open' }).eq('id', rfq_id);
  await audit(supabase, user, 'rfq_award', rfq_id, { rows: rows.length });
  revalidatePath(path(rfq_id, 'odul'));
}

/** PO from award: a separate draft PO per winning vendor; items linked to MR lines, prices from the bid tab. */
export async function createPoFromAward(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!, vendor_id = str(f, 'vendor_id')!;
  await requirePrice(supabase);
  const { data: rfq } = await supabase.from('rfq_r').select('*, mr(division, commodity, budget_item, project_id)').eq('id', rfq_id).single();
  const { data: aw } = await supabase.from('rfq_awards').select('qty, rfq_lines(id, item_no, description, unit, mr_line_id)').eq('vendor_id', vendor_id).in('rfq_line_id', ((await supabase.from('rfq_lines').select('id').eq('rfq_id', rfq_id)).data ?? []).map((x) => x.id));
  if (!aw?.length) fail(tx('No award for this vendor.'));
  const { data: qs } = await supabase.from('rfq_quotes').select('rfq_line_id, unit_price, currency, round').eq('rfq_id', rfq_id).eq('vendor_id', vendor_id).order('round', { ascending: false });
  const price = (lid: string) => qs?.find((q) => q.rfq_line_id === lid);
  const project_id = rfq.project_id ?? rfq.mr?.project_id;
  const { data: po, error } = await supabase.from('po').insert({ project_id, vendor_id, title: rfq.title, currency: price((aw[0] as any).rfq_lines.id)?.currency ?? 'TRY', division: rfq.mr?.division ?? '200', commodity: rfq.mr?.commodity ?? 'GEN', budget_item: rfq.mr?.budget_item, rfq_id, bidding_type: rfq.rfq_type === 'sole_source' ? 'sole_source' : rfq.rfq_type === 'e_auction' ? 'e_auction' : 'competitive' }).select('id, number').single();
  if (error) fail(error.message);
  const { data: mls } = await supabase.from('mr_lines_r').select('*').in('id', aw.map((a: any) => a.rfq_lines.mr_line_id).filter(Boolean));
  const rows = aw.map((a: any, i: number) => { const ml = mls?.find((m) => m.id === a.rfq_lines.mr_line_id); return { po_id: po.id, mr_line_id: a.rfq_lines.mr_line_id, item_no: i + 1, description: a.rfq_lines.description, qty: a.qty, unit: a.rfq_lines.unit, unit_price: price(a.rfq_lines.id)?.unit_price ?? 0, cost_code: ml?.cost_code, wps_code: ml?.wps_code, ros_date: ml?.ros_date, tag_no: ml?.tag_no, drawing_no: ml?.drawing_no, stock_code: ml?.stock_code, material_type: ml?.material_type, buyer: ml?.buyer }; });
  const { error: e2 } = await supabase.from('po_lines').insert(rows);
  if (e2) fail(e2.message);
  await audit(supabase, user, 'po_from_rfq', po.number, { rfq_id });
  redirect(`/app/orders/${po.id}`);
}

export async function addMessage(f: FormData) {
  const { supabase } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const { data: r } = await supabase.from('rfq_r').select('qa_deadline, status').eq('id', rfq_id).single();
  if (str(f, 'kind') === 'question' && r?.qa_deadline && r.qa_deadline < new Date().toISOString().slice(0, 10)) fail(tx('The Q&A period has ended; a new question cannot be recorded.'));
  const { error } = await supabase.from('rfq_messages').insert({ rfq_id, vendor_id: str(f, 'vendor_id'), kind: str(f, 'kind') ?? 'note', body: str(f, 'body') });
  if (error) fail(error.message);
  revalidatePath(path(rfq_id, 'iletisim'));
}

/** Cancel: reason code and note are required (asked in audits). */
export async function cancelRfq(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  if (!str(f, 'cancel_code') || !str(f, 'cancel_reason')) fail(tx('A reason code and description are required to cancel.'));
  await supabase.from('rfq').update({ status: 'cancelled', cancel_code: str(f, 'cancel_code'), cancel_reason: str(f, 'cancel_reason') }).eq('id', id);
  await audit(supabase, user, 'rfq_cancel', id, { code: str(f, 'cancel_code') });
  revalidatePath(path(id));
}
export async function setRfqStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  await supabase.from('rfq').update({ status: str(f, 'status') }).eq('id', id);
  await audit(supabase, user, `rfq_${str(f, 'status')}`, id);
  revalidatePath(path(id));
}

export async function setRfqRules(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('rfq').update({ tbe_required: f.get('tbe_required') === 'on', qty_tolerance_pct: num(f, 'qty_tolerance_pct') ?? 0 }).eq('id', id);
  if (error) fail(error.message);
  revalidatePath(path(id));
}
export async function addRfqMember(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'rfq_id')!;
  const { error } = await supabase.from('rfq_members').upsert({ rfq_id: id, user_id: str(f, 'user_id'), role: str(f, 'role') ?? 'viewer' });
  if (error) fail(error.message);
  revalidatePath(path(id));
}
export async function removeRfqMember(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'rfq_id')!;
  await supabase.from('rfq_members').delete().eq('rfq_id', id).eq('user_id', str(f, 'user_id')!).eq('role', str(f, 'role')!);
  revalidatePath(path(id));
}
