'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { addDays } from '@/lib/claims';
import type { PlanRow } from '@/lib/property';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';

const refresh = () => revalidatePath('/app/property', 'layout');
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const back = (f: FormData, to: string) => { const v = str(f, 'back'); return v && /^\/app\/property(\/|\?|$)/.test(v) ? v : to; };
const plan = (f: FormData): PlanRow[] => { try { const p = JSON.parse(String(f.get('plan') ?? '[]')); return Array.isArray(p) ? p.map((r) => ({ kind: r.kind, due_on: String(r.due_on ?? '').slice(0, 10) || null, amount: Number(r.amount) })) as PlanRow[] : []; } catch { return []; } };
const text = (f: FormData, ...keys: string[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)]));

// ── Units ──
export async function holdUnit(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('re_holds').insert({ unit_id: str(f, 'unit_id'), person: str(f, 'person'), phone: str(f, 'phone'), until_on: str(f, 'until_on') ?? addDays(todayIst(), 7), note: str(f, 'note') }).select('id'));
  refresh();
  ok(tx('The unit is held.'), back(f, '/app/property'));
}
export async function changeHold(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id')!, drop = str(f, 'what') === 'drop';
  must(await supabase.from('re_holds').update(drop ? { closed_on: todayIst(), result: 'dropped' } : { until_on: str(f, 'until_on') }).eq('id', id).is('closed_on', null).select('id'));
  refresh();
  ok(drop ? tx('The unit is free again.') : tx('Saved'), back(f, '/app/property'));
}
export async function saveUnit(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id')!;
  must(await supabase.from('re_units').update({ block: str(f, 'block') ?? '', floor: num(f, 'floor') ?? 0, code: str(f, 'code'), kind: str(f, 'kind'), layout: str(f, 'layout'), gross_m2: num(f, 'gross_m2'), net_m2: num(f, 'net_m2'), side: str(f, 'side') ?? 'ours', offer: str(f, 'offer') ?? 'sale', list_price: moneyIn(f, 'list_price'), list_rent: moneyIn(f, 'list_rent'), note: str(f, 'note') }).eq('id', id).select('id'));
  refresh();
  ok(tx('Saved'), back(f, '/app/property'));
}

// ── Sale and lease ──
export async function sell(f: FormData) {
  const { supabase, user } = await requireActive(), p = { ...text(f, 'person', 'phone', 'email', 'vendor_id', 'signed_on', 'promised_on', 'note'), amount: moneyIn(f, 'amount') };
  const { data, error } = await supabase.rpc('re_sell', { p_unit: str(f, 'unit_id'), p, p_plan: plan(f) });
  if (error) fail(error.message);
  await audit(supabase, user, 're_sell', String(data), { unit: str(f, 'unit_id'), amount: p.amount });
  refresh();
  ok(tx('The sale is recorded.'), `/app/property/sales?id=${data}`);
}
export async function rentOut(f: FormData) {
  const { supabase, user } = await requireActive();
  const p = { ...text(f, 'person', 'phone', 'email', 'vendor_id', 'start_on', 'end_on', 'deposit_by', 'raise_by', 'track_from', 'note'), amount: moneyIn(f, 'amount'), vat_pct: num(f, 'vat_pct'), pay_day: num(f, 'pay_day'), deposit: moneyIn(f, 'deposit'), raise_pct: num(f, 'raise_pct') };
  const { data, error } = await supabase.rpc('re_rent', { p_unit: str(f, 'unit_id'), p });
  if (error) fail(error.message);
  await audit(supabase, user, 're_rent', String(data), { unit: str(f, 'unit_id'), amount: p.amount });
  refresh();
  ok(tx('The lease is recorded.'), `/app/property/rents?id=${data}`);
}
export async function replan(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { error } = await supabase.rpc('re_replan', { p_deal: id, p_plan: plan(f) });
  if (error) fail(error.message);
  await audit(supabase, user, 're_replan', id);
  refresh();
  ok(tx('The new payment plan is saved.'), back(f, `/app/property/sales?id=${id}`));
}
export async function raiseRent(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, amount = moneyIn(f, 'amount');
  const { error } = await supabase.rpc('re_raise', { p_deal: id, p_from: str(f, 'from_on'), p_amount: amount, p_until: str(f, 'until_on'), p_note: str(f, 'note') });
  if (error) fail(error.message);
  await audit(supabase, user, 're_raise', id, { amount });
  refresh();
  ok(tx('The new rent is saved.'), back(f, `/app/property/rents?id=${id}`));
}
/** Keys, title deed, notice of the tenant, money given back, phone and note: everything that is one date or one line. */
export async function mark(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, p: Record<string, string | null> = {};
  for (const k of ['handed_on', 'deed_on', 'notice_on', 'leave_on', 'refunded_on', 'promised_on', 'phone', 'email', 'note', 'why']) if (f.has(k)) p[k] = str(f, k);
  const { error } = await supabase.rpc('re_mark', { p_deal: id, p });
  if (error) fail(error.message);
  if (p.deed_on || p.refunded_on) await audit(supabase, user, 're_mark', id, p);
  refresh();
  ok(tx('Saved'), back(f, '/app/property'));
}
export async function closeDeal(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, refund = moneyIn(f, 'refund') ?? 0, sale = str(f, 'kind') === 'sale';
  const { error } = await supabase.rpc('re_close', { p_deal: id, p_on: str(f, 'on') ?? todayIst(), p_reason: str(f, 'reason'), p_refund: refund });
  if (error) fail(error.message);
  await audit(supabase, user, 're_close', id, { refund });
  refresh();
  ok(sale ? tx('The sale is cancelled, the unit is free again.') : tx('The lease has ended, the unit is free again.'), back(f, '/app/property'));
}

// ── Money ──
export async function receive(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, amount = moneyIn(f, 'amount');
  const { error } = await supabase.rpc('re_receive', { p_deal: id, p_on: str(f, 'on') ?? todayIst(), p_amount: amount, p_method: str(f, 'method') ?? 'transfer', p_cash: str(f, 'cash_id'), p_note: str(f, 'note') });
  if (error) fail(error.message);
  await audit(supabase, user, 're_receive', id, { amount });
  refresh();
  ok(tx('The payment is entered.'), back(f, '/app/property/money'));
}
export async function cancelReceipt(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { error } = await supabase.rpc('re_receipt_cancel', { p_id: id, p_reason: str(f, 'reason') });
  if (error) fail(error.message);
  await audit(supabase, user, 're_receipt_cancel', id);
  refresh();
  ok(tx('The payment is cancelled.'), back(f, '/app/property/money'));
}
export async function noteCall(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('re_calls').insert({ deal_id: str(f, 'id'), promise_on: str(f, 'promise_on'), note: str(f, 'note') }).select('id'));
  refresh();
  ok(tx('The call is noted.'), back(f, '/app/property/money'));
}
export async function offsetDue(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'due')!;
  const { error } = await supabase.rpc('re_offset', { p_due: id });
  if (error) fail(error.message);
  await audit(supabase, user, 're_offset', id);
  refresh();
  ok(tx('The amount will be taken off the firm’s next progress payment.'), back(f, '/app/property/sales'));
}
export async function billRents(f: FormData) {
  const { supabase, user } = await requireActive(), month = str(f, 'month');
  const { data, error } = await supabase.rpc('re_bill', { p_month: month });
  if (error) fail(error.message);
  await audit(supabase, user, 're_bill', month ?? '', { n: data });
  refresh();
  if (!data) fail(tx('There is no rent without an invoice in that month.'));
  ok(tx('{n} draft invoices are waiting in accounting.', { n: Number(data) }), back(f, '/app/property/money'));
}

// ── Set-up ──
export async function saveBuilding(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id');
  const row = { name: str(f, 'name'), kind: str(f, 'kind') ?? 'housing', place: str(f, 'place'), country: (str(f, 'country') ?? 'TR').toUpperCase(), currency: str(f, 'currency') ?? 'TRY', project_id: str(f, 'project_id'), occupancy_on: str(f, 'occupancy_on'), manager_id: str(f, 'manager_id'), note: str(f, 'note'), ...(id ? { is_active: bool(f, 'is_active') } : {}) };
  const r = id ? await supabase.from('re_buildings').update(row).eq('id', id).select('id') : await supabase.from('re_buildings').insert(row).select('id');
  must(r);
  refresh();
  ok(tx('Saved'), `/app/property/setup?b=${(r.data as { id: string }[])[0].id}`);
}
/** One line per place on the floor: "2+1; 98; 79; 7600000; 38000" (layout, gross m², net m², price, monthly rent). */
export async function addUnits(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'building_id')!;
  const places = f.getAll('layout').map((l, i) => { const at = (k: string) => { const one = new FormData(); one.set('v', String(f.getAll(k)[i] ?? '')); return num(one, 'v'); }; return { layout: String(l).trim(), gross: at('gross'), net: at('net'), price: at('price'), rent: at('rent') }; }).filter((p) => p.layout || p.gross);
  const { data, error } = await supabase.rpc('re_add_units', { p_building: id, p_block: str(f, 'block') ?? '', p_from: num(f, 'from'), p_to: num(f, 'to'), p_layouts: places, p_first: num(f, 'first') ?? 1, p_kind: str(f, 'kind') ?? 'flat', p_offer: str(f, 'offer') ?? 'sale' });
  if (error) fail(error.message);
  if (!data) fail(tx('These units are there already.'));
  await audit(supabase, user, 're_add_units', id, { n: data });
  refresh();
  ok(tx('{n} units are added.', { n: Number(data) }), `/app/property?b=${id}`);
}
export async function removeUnit(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id')!;
  must(await supabase.from('re_units').delete().eq('id', id).select('id'));
  refresh();
  ok(tx('The unit is deleted.'), back(f, '/app/property'));
}
export async function reprice(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'building_id')!, how = str(f, 'how') ?? 'pct', value = how === 'pct' ? num(f, 'value') : moneyIn(f, 'value');
  const { data, error } = await supabase.rpc('re_reprice', { p_building: id, p_what: str(f, 'what') ?? 'price', p_how: how, p_value: value, p_block: str(f, 'block'), p_layout: str(f, 'layout') });
  if (error) fail(error.message);
  await audit(supabase, user, 're_reprice', id, { how, value, n: data });
  refresh();
  ok(tx('{n} free units have a new price.', { n: Number(data) }), back(f, `/app/property/setup?b=${id}`));
}
export async function saveSettings(f: FormData) {
  const { supabase, user } = await requireActive(), steps = [0, 1, 2, 3].map((i) => [num(f, `month${i}`), num(f, `share${i}`)]).filter(([m, p]) => m && p !== null);
  must(await supabase.from('re_settings').update({ max_discount: num(f, 'max_discount'), hold_days: num(f, 'hold_days'), withdraw_days: num(f, 'withdraw_days'), delivery_months: num(f, 'delivery_months'), refund_days: num(f, 'refund_days'), deposit_months: num(f, 'deposit_months'), keep_steps: steps, books_from: str(f, 'books_from'), cash_account_id: str(f, 'cash_account_id') }).not('org_id', 'is', null).select('org_id'));
  await audit(supabase, user, 're_settings', 'property');
  refresh();
  ok(tx('Saved'), '/app/property/setup');
}
export async function saveRate(f: FormData) {
  const { supabase } = await requireActive(), month = str(f, 'month');
  if (!month) fail(tx('Choose the month.'));
  must(await supabase.from('re_rates').upsert({ country: (str(f, 'country') ?? 'TR').toUpperCase(), month: `${month!.slice(0, 7)}-01`, pct: num(f, 'pct'), source: str(f, 'source') }, { onConflict: 'org_id,country,month' }).select('month'));
  refresh();
  ok(tx('Saved'), '/app/property/setup');
}
