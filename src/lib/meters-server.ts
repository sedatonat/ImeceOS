import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { FirmUse, Meter, MeterBill, MeterMonth, Reading } from './meters';

const figures = <T>(rows: T[], keys: (keyof T)[]): T[] => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, r[k] === null || r[k] === undefined ? null : Number(r[k])])) }));

export async function loadMeters(s: SupabaseClient): Promise<Meter[]> {
  const { data, error } = await s.from('cp_meters').select('id, project_id, camp_id, kind, code, place, main_id, vendor_id, pays, factor, price, currency, supplier, start_on, start_value, ended_on, note').order('code').order('id');
  if (error) throw new Error(error.message);
  return figures((data ?? []) as Meter[], ['factor', 'price', 'start_value']);
}
export async function loadMeterMonth(s: SupabaseClient, month: string): Promise<MeterMonth[]> {
  const { data, error } = await fetchAll<MeterMonth>(() => s.rpc('cp_meter_month', { p_month: month }), 'meter_id');
  if (error) throw new Error(error.message);
  return figures(data, ['used', 'usual', 'unit_price', 'amount', 'last_value', 'billed', 'counted']);
}
export async function loadFirmUse(s: SupabaseClient, month: string): Promise<FirmUse[]> {
  const { data, error } = await s.rpc('cp_meter_firms', { p_month: month });
  if (error) throw new Error(error.message);
  return figures((data ?? []) as FirmUse[], ['amount', 'charged']);
}
/** What each of these meters showed before a day. */
export async function numbersBefore(s: SupabaseClient, meters: string[], day: string): Promise<Map<string, number>> {
  const [m, r] = await Promise.all([s.from('cp_meters').select('id, start_value').in('id', meters), s.from('cp_readings').select('id, meter_id, value, new_from').in('meter_id', meters).lt('on_day', day).order('on_day', { ascending: false }).order('id').limit(1000)]);
  for (const x of [m, r]) if (x.error) throw new Error(x.error.message);
  return new Map([...(m.data ?? []).map((x) => [x.id, Number(x.start_value)] as const), ...(r.data ?? []).reverse().map((x) => [x.meter_id, Number(x.new_from ?? x.value)] as const)]);
}
/** Numbers and bills of one meter; the bills are those of the supplier's meter in front of it. */
export async function loadMeterHistory(s: SupabaseClient, m: Meter): Promise<{ readings: Reading[]; bills: MeterBill[] }> {
  const [r, b] = await Promise.all([s.from('cp_readings').select('id, meter_id, on_day, value, new_from, guess, note, created_by').eq('meter_id', m.id).order('on_day', { ascending: false }).order('id').limit(400),
    s.from('cp_meter_bills').select('id, meter_id, from_on, to_on, qty, amount, number').eq('meter_id', m.main_id ?? m.id).order('from_on', { ascending: false }).order('id').limit(60)]);
  for (const x of [r, b]) if (x.error) throw new Error(x.error.message);
  return { readings: figures((r.data ?? []) as Reading[], ['value', 'new_from']), bills: figures((b.data ?? []) as MeterBill[], ['qty', 'amount']) };
}
