// Reads litres and hours of the machines, the tanks and their dips (0167).
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Machine, Tank } from './fuel';

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v)), z = (v: unknown) => Number(v ?? 0);
export async function loadMachines(s: SupabaseClient, from: string, to: string): Promise<Machine[]> {
  const { data } = await fetchAll(() => s.rpc('eq_fuel', { p_from: from, p_to: to }), 'asset_id');
  return data.map((r: any) => ({ ...r, litres: z(r.litres), work_hours: z(r.work_hours), idle_hours: z(r.idle_hours), norm: n(r.norm), tank_lt: n(r.tank_lt), idle_litres: z(r.idle_litres), biggest: z(r.biggest) }) as Machine);
}
export async function loadTanks(s: SupabaseClient, days = 30): Promise<Tank[]> {
  const { data } = await s.rpc('eq_fuel_tanks', { p_days: days });
  return ((data ?? []) as any[]).map((r) => ({ ...r, capacity: z(r.capacity), min_level: z(r.min_level), level: z(r.level), dip: n(r.dip), dip_book: n(r.dip_book), prev_dip: n(r.prev_dip), came: z(r.came), went: z(r.went), machines: z(r.machines) }) as Tank).sort((a, b) => a.name.localeCompare(b.name, 'tr') || a.id.localeCompare(b.id));
}
export type Dip = { id: string; on_day: string; litres: number; book: number; note: string | null; created_by: string | null };
export async function loadDips(s: SupabaseClient, tank: string): Promise<Dip[]> {
  const { data } = await s.from('eq_fuel_dips').select('id, on_day, litres, book, note, created_by').eq('tank_id', tank).order('on_day', { ascending: false }).limit(30);
  return ((data ?? []) as any[]).map((d) => ({ ...d, litres: z(d.litres), book: z(d.book) }));
}
export type FuelDay = { id: string; work_date: string; work_hours: number; standby_hours: number; fuel_lt: number; project_id: string | null; operator_name: string | null; note: string | null };
export async function loadFuelDays(s: SupabaseClient, asset: string, from: string): Promise<FuelDay[]> {
  const { data } = await s.from('eq_usage').select('id, work_date, work_hours, standby_hours, fuel_lt, project_id, operator_name, note').eq('asset_id', asset).gte('work_date', from).order('work_date', { ascending: false }).order('id').limit(120);
  return ((data ?? []) as any[]).map((d) => ({ ...d, work_hours: z(d.work_hours), standby_hours: z(d.standby_hours), fuel_lt: z(d.fuel_lt) }));
}
export type FuelClass = { code: string; name: string; norm: number | null };
export async function loadFuelClasses(s: SupabaseClient): Promise<FuelClass[]> {
  const [{ data }, { data: own }] = await Promise.all([s.from('eq_classes').select('code, name').order('sort').order('code').limit(300), s.from('eq_fuel_norms').select('class_code, lh')]), by = new Map((own ?? []).map((r: any) => [r.class_code, Number(r.lh)]));
  return ((data ?? []) as any[]).map((c) => ({ code: c.code, name: c.name, norm: by.get(c.code) ?? null }));
}
/** What a litre costs, from the equipment settings. The row of the company comes after the one that is shared. */
export async function loadFuelPrice(s: SupabaseClient): Promise<{ amount: number; cur: string } | null> {
  const { data } = await s.from('eq_settings').select('value, org_id').eq('key', 'fuel_price').order('org_id', { nullsFirst: true }), v = (data ?? []).at(-1)?.value as { amount?: number; currency?: string } | undefined;
  return v?.amount ? { amount: Number(v.amount), cur: v.currency ?? 'EUR' } : null;
}
