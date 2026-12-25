'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { monthOf } from '@/lib/camp';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, num, str } from '@/lib/form';
import { readingOf } from '@/lib/meters';
import { numbersBefore } from '@/lib/meters-server';
import { notNumber, twoMeanings } from '@/lib/number';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HERE = '/app/camp/meters', again = () => { revalidatePath(HERE); revalidatePath('/app/alerts'); };
const back = (f: FormData) => { const v = str(f, 'back'); return v && /^\/app\/camp\/meters(\?|$)/.test(v) ? v : HERE; };

/** The round of a day: the numbers of all meters of a site in one go. */
export async function readMeters(f: FormData) {
  const { supabase } = await requireActive(), meters = f.getAll('meter').map(String), day = str(f, 'day'), unsure = meters.filter((m) => twoMeanings(str(f, `v_${m}`)));
  const before = unsure.length && day ? await numbersBefore(supabase, unsure, day) : new Map<string, number>();
  const read = (m: string) => { const raw = str(f, `v_${m}`), n = readingOf(raw, before.get(m) ?? null); return Number.isNaN(n) ? fail(notNumber(raw)) : n; };
  const rows = meters.map((m) => ({ meter: m, value: read(m), new_from: num(f, `n_${m}`), guess: bool(f, `g_${m}`), note: str(f, `t_${m}`), sure: bool(f, 'sure') })).filter((r) => r.value !== null);
  const { data, error } = await supabase.rpc('cp_meter_read', { p_day: day, p_rows: rows });
  if (error) fail(error);
  again();
  ok(Number(data) === 1 ? tx('The number is saved.') : tx('{n} numbers are saved.', { n: Number(data) }), back(f));
}
export async function dropReading(f: FormData) {
  const { supabase } = await requireActive(), { error } = await supabase.rpc('cp_meter_unread', { p_id: str(f, 'id') });
  if (error) fail(error);
  again();
}
export async function saveMeter(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id');
  const { data, error } = await supabase.rpc('cp_meter_save', { p: { id, project_id: str(f, 'project_id'), camp_id: str(f, 'camp_id'), kind: str(f, 'kind'), code: str(f, 'code'), place: str(f, 'place'), main_id: str(f, 'main_id'), vendor_id: str(f, 'vendor_id'), pays: !bool(f, 'free'), factor: num(f, 'factor'),
    price: num(f, 'price'), currency: str(f, 'currency'), supplier: str(f, 'supplier'), start_on: str(f, 'start_on'), start_value: num(f, 'start_value'), ended_on: str(f, 'ended_on'), note: str(f, 'note') } });
  if (error) fail(error);
  await audit(supabase, user, 'meter_save', data as string);
  again();
  ok(tx('Saved'), `${back(f)}${back(f).includes('?') ? '&' : '?'}id=${data}`);
}
export async function dropMeter(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), { error } = await supabase.rpc('cp_meter_drop', { p_id: id });
  if (error) fail(error);
  await audit(supabase, user, 'meter_drop', id!);
  again();
  ok(tx('The meter is deleted.'), back(f));
}
export async function saveMeterBill(f: FormData) {
  const { supabase } = await requireActive(), { error } = await supabase.rpc('cp_meter_bill_save', { p: { id: str(f, 'id'), meter_id: str(f, 'meter_id'), from_on: str(f, 'from_on'), to_on: str(f, 'to_on'), qty: num(f, 'qty'), amount: moneyIn(f, 'amount'), number: str(f, 'number') } });
  if (error) fail(error);
  again();
}
export async function dropMeterBill(f: FormData) {
  const { supabase } = await requireActive(), { error } = await supabase.rpc('cp_meter_bill_drop', { p_id: str(f, 'id') });
  if (error) fail(error);
  again();
}
/** One firm or all firms of a site: every one becomes a receivable of its own. */
export async function chargeMeters(f: FormData) {
  const { supabase, user } = await requireActive(), project = str(f, 'project'), month = monthOf(`${str(f, 'month')}-01`), firms = f.getAll('firm').map(String).filter(Boolean);
  for (const firm of firms) { const { error } = await supabase.rpc('cp_meter_charge', { p_project: project, p_vendor: firm, p_month: month }); if (error) fail(error); }
  await audit(supabase, user, 'meter_charge', project!, { month, firms: firms.length });
  again();
  ok(firms.length === 1 ? tx('Recorded as a receivable. It is offset from the next progress payment.') : tx('{n} firms are charged.', { n: firms.length }), back(f));
}
export async function undoMeterCharge(f: FormData) {
  const { supabase, user } = await requireActive(), { error } = await supabase.rpc('cp_meter_charge_undo', { p_id: str(f, 'id') });
  if (error) fail(error);
  await audit(supabase, user, 'meter_charge_undo', str(f, 'id')!);
  again();
  ok(tx('The charge is taken back.'), back(f));
}
