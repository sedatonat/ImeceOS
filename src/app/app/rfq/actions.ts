'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { moneyIn, num, str } from '@/lib/form';
import { requirePrice } from '@/lib/price';
import { tx } from '@/lib/tx';
import { notify } from '@/lib/notify';
import { rfqTerms } from '@/lib/rfq-terms';
import { mailAll } from '@/lib/supplier-mail';
import { RFQ_LINE_EXTRA, readFields } from '@/lib/line-fields';
import { todayIst } from '@/lib/day';

const path = (id: string, tab?: string) => `/app/rfq/${id}${tab ? '?sekme=' + tab : ''}`;

/** RFQ from an approved MR: items are copied with remaining quantities awaiting order, vendors are suggested by category. */
export async function createRfqFromMr(f: FormData) {
  const { supabase, user } = await requireActive();
  const mr_id = str(f, 'mr_id');
  const { data: mr } = await supabase.from('mr').select('title, status, project_id, category_code, division, commodity, company_id, job_number_id').eq('id', mr_id).single();
  if (mr?.status !== 'approved') fail(tx('An RFQ can only be opened from an approved requisition.'));
  const { data: rfq, error } = await supabase.from('rfq').insert({ mr_id, title: mr.title, project_id: mr.project_id, category_code: mr.category_code, buyer: user.id, originator: user.id, division: mr.division, commodity: mr.commodity, company_id: mr.company_id, job_number_id: mr.job_number_id }).select('id, number').single();
  if (error) fail(error.message);
  const { data: lines } = await supabase.from('v_mr_lines').select('id, item_no, description, qty, unit, ordered_qty, deleted').eq('mr_id', mr_id);
  const rows = (lines ?? []).filter((l: any) => !l.deleted && Number(l.qty) > Number(l.ordered_qty)).map((l: any) => ({ rfq_id: rfq.id, mr_line_id: l.id, item_no: l.item_no, description: l.description, qty: Number(l.qty) - Number(l.ordered_qty), unit: l.unit }));
  if (rows.length) await supabase.from('rfq_lines').insert(rows);
  await audit(supabase, user, 'create_rfq', rfq.number, { lines: rows.length });
  redirect(path(rfq.id, 'teklifci'));
}

export async function createRfq(f: FormData) {
  const { supabase, user } = await requireActive();
  const t = rfqTerms(f);
  const { data, error } = await supabase.from('rfq').insert({ ...t, originator: t.originator ?? user.id, title: str(f, 'title'), rfq_type: str(f, 'rfq_type') ?? 'competitive', project_id: str(f, 'project_id'), category_code: str(f, 'category_code'), buyer: user.id }).select('id, number').single();
  if (error) fail(error.message);
  if (str(f, 'tech_admin')) {
    const { error: me } = await supabase.from('rfq_members').upsert({ rfq_id: data.id, user_id: str(f, 'tech_admin'), role: 'tech_admin' });
    if (me) fail(me.message);
  }
  await audit(supabase, user, 'create_rfq', data.number);
  redirect(path(data.id));
}

/** A draft blanket agreement with the lines and prices this firm won. */
export async function agreementFromAward(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data, error } = await supabase.rpc('ba_from_award', { p_rfq: str(f, 'rfq_id'), p_vendor: str(f, 'vendor_id') });
  if (error) fail(error);
  await audit(supabase, user, 'create_ba', String(data));
  ok(tx('The draft agreement holds the awarded lines and prices. Enter until when it is valid, then send it for approval.'), `/app/agreements/${data}`);
}

/** Delivery, payment, instruction, contact and closing terms of an open RFQ. */
export async function saveRfqTerms(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: r } = await supabase.from('rfq_r').select('status, number').eq('id', id).single();
  if (r?.status !== 'open') fail(tx('Only an open RFQ can be edited.'));
  // The firms hear of another closing time. A minute is none: a day without an hour comes back from the form as 23:59.
  const closes = async () => Date.parse((await supabase.rpc('rfq_mail_facts', { p_rfq: id })).data?.closes_at ?? '') || 0, before = await closes();
  const { error } = await supabase.from('rfq').update(rfqTerms(f)).eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, 'update_rfq_terms', r.number);
  const after = await closes(), told = after && Math.abs(after - before) > 6e4 ? await mailAll(supabase, id, 'notice', { about: 'moved' }) : '';
  revalidatePath(path(id));
  if (told) ok(told);
}

export async function updateRfqLine(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, rfq_id = str(f, 'rfq_id')!;
  const { data: r } = await supabase.from('rfq_r').select('status').eq('id', rfq_id).single();
  if (r?.status !== 'open') fail(tx('Only an open RFQ can be edited.'));
  const { error } = await supabase.from('rfq_lines').update(readFields(f, RFQ_LINE_EXTRA)).eq('id', id).eq('rfq_id', rfq_id);
  if (error) fail(error.message);
  revalidatePath(path(rfq_id, 'kalem'));
}

export async function updateRfq(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data: r } = await supabase.from('rfq_r').select('status, eval_criteria').eq('id', id).single();
  const patch: any = { title: str(f, 'title'), rfq_type: str(f, 'rfq_type'), category_code: str(f, 'category_code'), budget: moneyIn(f, 'budget'), buyer: str(f, 'buyer') };
  // Evaluation criteria are sent only when changed: after the first quote they are locked (0092).
  if ((str(f, 'eval_criteria') ?? null) !== (r?.eval_criteria ?? null)) patch.eval_criteria = str(f, 'eval_criteria');
  const { error } = await supabase.from('rfq').update(patch).eq('id', id);
  if (error) fail(error.message);
  revalidatePath(path(id));
}

/** Bulk bidder add: all selected vendors (from the category suggestion). */
export async function setBidderPassive(f: FormData) {
  const { supabase } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const on = str(f, 'on') === '1';
  // When undone the quote is kept and "participation" is not asked again
  // Whether a quote exists is read from the quotes themselves, so it does not depend on the right to see prices.
  const { data: hasQuote } = await supabase.rpc('rfq_has_quote', { p_rfq: rfq_id, p_vendor: str(f, 'vendor_id')! });
  await supabase.from('rfq_vendors').update({ status: on ? 'declined' : hasQuote ? 'quoted' : 'invited', passive_at: on ? new Date().toISOString() : null }).eq('rfq_id', rfq_id).eq('vendor_id', str(f, 'vendor_id'));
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
  const rfq_id = str(f, 'rfq_id')!, vendor_id = str(f, 'vendor_id')!, round = num(f, 'round') ?? 1, lead_days = num(f, 'lead_days');
  const [{ data: bidder }, { data: rq }] = await Promise.all([supabase.from('rfq_vendors_r').select('tech_result').eq('rfq_id', rfq_id).eq('vendor_id', vendor_id).single(), supabase.from('rfq_r').select('tbe_required').eq('id', rfq_id).single()]);
  if (bidder?.tech_result === 'rejected') fail(tx('No price can be entered for a vendor rejected in technical evaluation.'));
  if (rq?.tbe_required && (!bidder?.tech_result || bidder.tech_result === 'pending')) fail(tx('Technical evaluation is required for this RFQ: no price can be entered for a vendor whose evaluation is not complete. (Technical tab → enter the result; the rule can be switched off on the RFQ main tab.)'));
  const { data: lines } = await supabase.from('rfq_lines').select('id').eq('rfq_id', rfq_id);
  // Telling a 0 price from "no quote": blank = no quote; 0 is accepted only when "free of charge" is ticked
  for (const l of lines ?? []) { const v = num(f, 'p_' + l.id); if (v === 0 && f.get('free_' + l.id) !== 'on') fail(tx('Unit price was entered as 0. Leave it blank if there is no quote; if it really is free, tick the "free of charge" box on the line.')); if (v !== null && v < 0) fail(tx('Unit price cannot be negative.')); }
  const rows = (lines ?? []).map((l) => ({ rfq_id, rfq_line_id: l.id, vendor_id, round, unit_price: num(f, 'p_' + l.id), currency: str(f, 'currency') ?? 'TRY', lead_days, compliant: f.get('nc_' + l.id) !== 'on', remarks: str(f, 'r_' + l.id) })).filter((r) => r.unit_price !== null);
  if (!rows.length) fail(tx('Enter at least one item price.'));
  const { data: sealed } = await supabase.rpc('rfq_is_sealed', { p_rfq: rfq_id });
  const { error } = sealed ? await supabase.from('rfq_quotes').insert(rows) : await supabase.from('rfq_quotes').upsert(rows, { onConflict: 'rfq_line_id,vendor_id,round' });
  if (error?.code === '23505') fail(tx('This vendor\'s quote is already recorded and sealed until the bid closure.'));
  if (error) fail(error.message);
  // Quote total = Σ quantity × unit price (last round per item). The database writes it when rfq_quotes changes (0053);
  // it is not written here so the two calculations cannot diverge (the sum of unit prices used to be written).
  const { error: totalError } = await supabase.from('rfq_vendors').update({ status: 'quoted', currency: str(f, 'currency') ?? 'TRY', lead_days, payment_terms: str(f, 'payment_terms'), validity_date: str(f, 'validity_date'), delivery_terms: str(f, 'delivery_terms') }).eq('rfq_id', rfq_id).eq('vendor_id', vendor_id);
  if (totalError) fail(totalError.message);
  await audit(supabase, user, 'rfq_quote', rfq_id, { vendor_id, round, lines: rows.length });
  revalidatePath(path(rfq_id, 'teklif'));
}

export async function saveTech(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const r = str(f, 'tech_result');
  if (r === 'rejected' && !str(f, 'tech_notes')) fail(tx('Write a reason for a technical rejection.'));
  const { error } = await supabase.from('rfq_vendors').update({ tech_result: r, tech_notes: str(f, 'tech_notes') }).eq('rfq_id', rfq_id).eq('vendor_id', str(f, 'vendor_id'));
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_tech', rfq_id, { vendor: str(f, 'vendor_id'), r });
  revalidatePath(path(rfq_id, 'teknik'));
}

/** Every firm that still waits for its technical result passes at once; the closed envelopes of these firms open with it (0189). */
export async function saveTechAll(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  // Somebody may have given a result since the page was opened: that one stays.
  const { data: now } = await supabase.from('rfq_vendors_r').select('vendor_id, tech_result').eq('rfq_id', rfq_id).in('vendor_id', f.getAll('vendor_id').map(String));
  const { data, error } = await supabase.from('rfq_vendors').update({ tech_result: 'accepted' }).eq('rfq_id', rfq_id).in('vendor_id', (now ?? []).filter((v) => !v.tech_result || v.tech_result === 'pending').map((v) => v.vendor_id)).select('vendor_id');
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_tech', rfq_id, { vendors: data?.length ?? 0, r: 'accepted' });
  revalidatePath(path(rfq_id, 'teknik'));
  ok(tx('{n} firms are technically acceptable.', { n: data?.length ?? 0 }), path(rfq_id, 'teknik'));
}

/** Award: per item (split awards supported). The "lowest" shortcut gives each item to the lowest acceptable quote. */
export async function saveAwards(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const { data: lines } = await supabase.from('rfq_lines').select('id, qty').eq('rfq_id', rfq_id);
  const { data: quotes } = await supabase.from('rfq_quotes').select('rfq_line_id, vendor_id, unit_price, compliant, round').eq('rfq_id', rfq_id);
  const { data: bidders } = await supabase.from('rfq_vendors_r').select('vendor_id, tech_result, status').eq('rfq_id', rfq_id);
  const okV = new Set((bidders ?? []).filter((b) => b.tech_result !== 'rejected' && b.status !== 'declined').map((b) => b.vendor_id));
  // Vendors with a live order keep their award lines as they are (the database refuses changes: 0092 rfq_award_lock).
  const { data: livePo } = await supabase.from('po').select('vendor_id').eq('rfq_id', rfq_id).not('status', 'in', '(cancelled,declined)');
  const lockedV = new Set((livePo ?? []).map((p) => p.vendor_id));
  const lineIds = (lines ?? []).map((l) => l.id), { data: decided } = await supabase.rpc('rfq_auction_won', { p_rfq: rfq_id }), won = Map.groupBy((decided ?? []) as { rfq_line_id: string; vendor_id: string; qty: number }[], (w) => w.rfq_line_id);
  const { data: before } = lineIds.length ? await supabase.from('rfq_awards').select('rfq_line_id, vendor_id, qty').in('rfq_line_id', lineIds) : { data: [] as any[] };
  const kept = (before ?? []).filter((a) => lockedV.has(a.vendor_id));
  const rows: any[] = [];
  for (const l of lines ?? []) {
    const keptHere = kept.filter((a) => a.rfq_line_id === l.id);
    // A line an auction has decided goes to its winner, or to the firms that share it, whatever the form says.
    if (won.has(l.id)) { for (const w of won.get(l.id)!) if (!lockedV.has(w.vendor_id)) rows.push({ rfq_line_id: l.id, vendor_id: w.vendor_id, qty: w.qty }); continue; }
    if (str(f, 'mode') === 'lowest') {
      if (keptHere.length) continue;
      const best = (quotes ?? []).filter((q) => q.rfq_line_id === l.id && q.compliant && okV.has(q.vendor_id) && q.unit_price !== null).sort((a, b) => Number(a.unit_price) - Number(b.unit_price))[0];
      if (best) rows.push({ rfq_line_id: l.id, vendor_id: best.vendor_id, qty: l.qty });
    } else {
      for (const k of f.keys()) if (k.startsWith(`a_${l.id}_`)) {
        const vid = k.split('_')[2], q = num(f, k);
        if (lockedV.has(vid)) { if ((q ?? 0) !== Number(keptHere.find((a) => a.vendor_id === vid)?.qty ?? 0)) fail(tx('The award is locked because an order has been opened.')); continue; }
        if (q) rows.push({ rfq_line_id: l.id, vendor_id: vid, qty: q });
      }
      const sum = rows.filter((r) => r.rfq_line_id === l.id).reduce((a, r) => a + r.qty, 0) + keptHere.reduce((a, r) => a + Number(r.qty), 0);
      if (sum > Number(l.qty) + 1e-9) fail(tx('The award total of an item exceeds the RFQ quantity.'));
    }
  }
  // One step in the database (0121): when a rule refuses the new award, the old one stays.
  const { error } = await supabase.rpc('rfq_save_awards', { p_rfq: rfq_id, p_rows: rows });
  if (error) fail(error);
  await audit(supabase, user, 'rfq_award', rfq_id, { rows: rows.length });
  revalidatePath(path(rfq_id, 'odul'));
}

/** PO from award: a separate draft PO per winning vendor; items linked to MR lines, prices from the bid tab. */
export async function createPoFromAward(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!, vendor_id = str(f, 'vendor_id')!;
  await requirePrice(supabase);
  const { data: rfq } = await supabase.from('rfq_r').select('*, mr(division, commodity, budget_item, project_id)').eq('id', rfq_id).single();
  const { data: aw } = await supabase.from('rfq_awards').select('qty, rfq_lines(id, item_no, description, unit, mr_line_id, stock_code, material_type, category_code, third_party_code, brand, model)').eq('vendor_id', vendor_id).in('rfq_line_id', ((await supabase.from('rfq_lines').select('id').eq('rfq_id', rfq_id)).data ?? []).map((x) => x.id));
  if (!aw?.length) fail(tx('No award for this vendor.'));
  const { data: dec } = await supabase.from('rfq_award_decisions').select('outcome').eq('rfq_id', rfq_id).eq('vendor_id', vendor_id).maybeSingle();
  if (dec?.outcome !== 'selected') fail(tx('Record the award decision and its reason before creating the order (Award decision table).'));
  const { data: qs } = await supabase.from('rfq_quotes').select('rfq_line_id, unit_price, currency, round').eq('rfq_id', rfq_id).eq('vendor_id', vendor_id).order('round', { ascending: false });
  const price = (lid: string) => qs?.find((q) => q.rfq_line_id === lid);
  const { data: won } = await supabase.rpc('rfq_auction_won', { p_rfq: rfq_id }), auctioned = ((won ?? []) as { vendor_id: string }[]).some((w) => w.vendor_id === vendor_id);
  const { data: mls } = await supabase.from('mr_lines_r').select('*').in('id', aw.map((a: any) => a.rfq_lines.mr_line_id).filter(Boolean));
  const { data: mrs } = mls?.length ? await supabase.from('mr').select('id, project_id, division, commodity, budget_item').in('id', [...new Set(mls.map((m) => m.mr_id))]) : { data: [] as any[] };
  // A request can carry the lines of several sites (0167): every site gets its own order.
  const line = (a: any) => mls?.find((m) => m.id === a.rfq_lines.mr_line_id), asker = (a: any) => mrs?.find((m) => m.id === line(a)?.mr_id), site = (a: any): string => asker(a)?.project_id ?? rfq.project_id ?? rfq.mr?.project_id, sites = [...new Set(aw.map(site))];
  const head = (id: string) => { const own = aw.filter((a) => site(a) === id), m = rfq.mr ?? asker(own[0]); return { project_id: id, vendor_id, title: rfq.title, currency: price((own[0] as any).rfq_lines.id)?.currency ?? 'TRY', division: m?.division ?? '200', commodity: m?.commodity ?? 'GEN', budget_item: m?.budget_item ?? null, rfq_id, bidding_type: auctioned ? 'e_auction' : rfq.rfq_type === 'sole_source' ? 'sole_source' : rfq.rfq_type === 'e_auction' ? 'e_auction' : 'competitive' }; };
  const { data: pos, error } = await supabase.from('po').insert(sites.map(head)).select('id, number, project_id');
  if (error) fail(error.message);
  const rows = sites.flatMap((id) => aw.filter((a) => site(a) === id).map((a: any, i: number) => { const ml = line(a); return { po_id: pos!.find((p) => p.project_id === id)!.id, mr_line_id: a.rfq_lines.mr_line_id, item_no: i + 1, description: a.rfq_lines.description, qty: a.qty, unit: a.rfq_lines.unit, unit_price: price(a.rfq_lines.id)?.unit_price ?? 0, cost_code: ml?.cost_code, wps_code: ml?.wps_code, ros_date: ml?.ros_date, tag_no: ml?.tag_no, drawing_no: ml?.drawing_no, stock_code: a.rfq_lines.stock_code ?? ml?.stock_code, material_type: a.rfq_lines.material_type ?? ml?.material_type, buyer: ml?.buyer, category_code: a.rfq_lines.category_code ?? ml?.category_code, third_party_code: a.rfq_lines.third_party_code ?? ml?.third_party_code, brand: a.rfq_lines.brand ?? ml?.brand, model: a.rfq_lines.model ?? ml?.model, classification_1: ml?.classification_1, classification_2: ml?.classification_2 }; }));
  const { error: e2 } = await supabase.from('po_lines').insert(rows);
  if (e2) fail(e2.message);
  for (const p of pos!) await audit(supabase, user, 'po_from_rfq', p.number, { rfq_id });
  if (pos!.length > 1) ok(tx('{n} orders are written, one for each site: {list}', { n: pos!.length, list: pos!.map((p) => p.number).join(', ') }), path(rfq_id, 'odul'));
  redirect(`/app/orders/${pos![0].id}`);
}

export async function addMessage(f: FormData) {
  const { supabase } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const { data: r } = await supabase.from('rfq_r').select('qa_deadline, status').eq('id', rfq_id).single();
  if (str(f, 'kind') === 'question' && r?.qa_deadline && r.qa_deadline < todayIst()) fail(tx('The Q&A period has ended; a new question cannot be recorded.'));
  const { error } = await supabase.from('rfq_messages').insert({ rfq_id, vendor_id: str(f, 'vendor_id'), kind: str(f, 'kind') ?? 'note', body: str(f, 'body'), category: str(f, 'category') });
  if (error) fail(error.message);
  revalidatePath(path(rfq_id, 'iletisim'));
}

/** Cancel: reason code and note are required (asked in audits). */
export async function cancelRfq(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  if (!str(f, 'cancel_code') || !str(f, 'cancel_reason')) fail(tx('A reason code and description are required to cancel.'));
  const { error } = await supabase.from('rfq').update({ status: 'cancelled', cancel_code: str(f, 'cancel_code'), cancel_reason: str(f, 'cancel_reason') }).eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_cancel', id, { code: str(f, 'cancel_code') });
  const told = await mailAll(supabase, id, 'notice', { about: 'cancelled' }); // without the reason: it is written for the audit
  revalidatePath(path(id));
  if (told) ok(told);
}
export async function setRfqStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('rfq').update({ status: str(f, 'status') }).eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, `rfq_${str(f, 'status')}`, id);
  revalidatePath(path(id));
}

export async function setRfqRules(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('rfq').update({ tbe_required: f.get('tbe_required') === 'on', qty_tolerance_pct: num(f, 'qty_tolerance_pct') ?? 0, nda_required: f.get('nda_required') === 'on' }).eq('id', id);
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

// ───────── Wave 3 (0092): award decision, criteria unlock, conflict-of-interest declaration ─────────
const OUTCOMES = ['selected', 'not_selected', 'eliminated'];

/** Award decision: one row per bidder (outcome, reason code, reason). Vendors with a live order are locked and skipped. */
export async function saveAwardDecisions(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const vids = f.getAll('vendor_id').map(String).filter(Boolean);
  const { data: livePo } = await supabase.from('po').select('vendor_id').eq('rfq_id', rfq_id).not('status', 'in', '(cancelled,declined)');
  const lockedV = new Set((livePo ?? []).map((p) => p.vendor_id));
  const rows: any[] = [];
  for (const vid of vids) {
    if (lockedV.has(vid)) continue;
    const outcome = str(f, 'o_' + vid), reason_code = str(f, 'c_' + vid), reason_text = str(f, 't_' + vid) ?? '';
    if (!outcome || !OUTCOMES.includes(outcome)) continue;
    if (!reason_code) fail(tx('Select a reason code for every bidder.'));
    if (outcome === 'selected' && f.get('rank_' + vid) !== '1' && reason_code === 'lowest_compliant') fail(tx('A reason is required for an award to a quote that is not the lowest'));
    if (reason_text.trim().length < 5) fail(outcome === 'selected' && f.get('rank_' + vid) !== '1' ? tx('A reason is required for an award to a quote that is not the lowest') : tx('Write a reason of at least 5 characters for every bidder.'));
    rows.push({ rfq_id, vendor_id: vid, outcome, reason_code, reason_text: reason_text.trim() });
  }
  if (!rows.length) fail(tx('Nothing to save.'));
  const { error } = await supabase.from('rfq_award_decisions').upsert(rows, { onConflict: 'rfq_id,vendor_id' });
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_award_decision', rfq_id, { rows: rows.map((r) => ({ v: r.vendor_id, o: r.outcome, c: r.reason_code })) });
  revalidatePath(path(rfq_id, 'odul'));
}

/** Unlock the evaluation criteria with a reason (procurement.bid_eval.unlock; written to the audit log by the database). */
export async function unlockCriteria(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.rpc('rfq_unlock_criteria', { p_rfq: id, p_reason: str(f, 'reason') ?? '' });
  if (error) fail(error.message);
  revalidatePath(path(id));
}

/** Conflict-of-interest declaration of the signed-in user for this RFQ. A declared conflict is sent to the RFQ buyer. */
export async function saveCoi(f: FormData) {
  const { supabase, user } = await requireActive();
  const rfq_id = str(f, 'rfq_id')!;
  const has_conflict = str(f, 'has_conflict') === '1';
  const conflict_vendor_ids = has_conflict ? f.getAll('conflict_vendor_id').map(String).filter(Boolean) : [];
  if (has_conflict && !conflict_vendor_ids.length) fail(tx('Select the vendors you have a conflict of interest with.'));
  const { error } = await supabase.from('rfq_coi').upsert({ rfq_id, user_id: user.id, has_conflict, conflict_vendor_ids, note: str(f, 'note') }, { onConflict: 'rfq_id,user_id' });
  if (error) fail(error.message);
  await audit(supabase, user, 'rfq_coi', rfq_id, { has_conflict, vendors: conflict_vendor_ids.length });
  if (has_conflict) {
    const { data: r } = await supabase.from('rfq_r').select('number, buyer').eq('id', rfq_id).maybeSingle();
    if (r?.buyer) await notify(supabase, { event: 'entry', userIds: [r.buyer], actorId: user.id, title: tx('Conflict of interest declared on {a}', { a: r.number }), body: str(f, 'note') ?? undefined, link: path(rfq_id, 'teknik'), dedupe: (u) => `coi-${rfq_id}-${user.id}-${u}-${Date.now()}` });
  }
  revalidatePath(path(rfq_id));
}
