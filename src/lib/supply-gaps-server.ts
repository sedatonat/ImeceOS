import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Box, TariffStep } from './containers';
import type { OpenOrder } from './closing';
import type { RealCost } from './real-cost';
import type { Ask, Need } from './surplus';
import type { Away, Load } from './workload';

const call = async <T>(s: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> => { const { data, error } = await s.rpc(fn, args); if (error) throw new Error(error.message); return data as T; };
const list = async <T>(s: SupabaseClient, fn: string, args?: Record<string, unknown>) => (await call<T[] | null>(s, fn, args)) ?? [];

export const loadRealCosts = (s: SupabaseClient, from?: string) => list<RealCost>(s, 'lg_real_costs', from ? { p_from: from } : {});
export const loadOpenOrders = (s: SupabaseClient) => list<OpenOrder>(s, 'po_close_list');
export const loadBoxes = (s: SupabaseClient, past = 365) => list<Box>(s, 'lg_container_clock', { p_past: past });
export const loadNeeds = (s: SupabaseClient, mr?: string) => list<Need>(s, 'wh_elsewhere', mr ? { p_mr: mr } : {});
export const loadLoad = (s: SupabaseClient) => call<Load>(s, 'tm_workload');
export const loadAway = (s: SupabaseClient, from: string, to: string) => list<Away>(s, 'tm_away', { p_from: from, p_to: to });

export type Tariff = { id: string; line: string | null; country: string | null; size: string | null; free_days: number; steps: TariffStep[]; currency: string; since: string; note: string | null };
export async function loadTariffs(s: SupabaseClient): Promise<Tariff[]> {
  const { data, error } = await s.from('lg_container_terms').select('id, line, country, size, free_days, steps, currency, since, note').order('line', { nullsFirst: false }).order('country').order('since', { ascending: false }).limit(300);
  if (error) throw new Error(error.message);
  return (data ?? []) as Tariff[];
}
export async function loadAsks(s: SupabaseClient): Promise<Ask[]> {
  const { data, error } = await fetchAll<Ask>(() => s.from('wh_asks').select('id, mr_line_id, description, unit, qty, from_project_id, from_warehouse_id, to_project_id, needed_on, note, status, given_qty, send_on, answer, asked_by, asked_at, answered_by, answered_at, transfer_id'));
  if (error) throw new Error(error.message);
  return data.map((a) => ({ ...a, qty: Number(a.qty), given_qty: a.given_qty === null ? null : Number(a.given_qty) })).sort((a, b) => b.asked_at.localeCompare(a.asked_at));
}
/** Freight and customs invoices of the last year that reached no order. */
export async function loadUnshared(s: SupabaseClient, from: string) {
  const { data, error } = await fetchAll<any>(() => s.from('logistics_costs').select('id, kind, invoice_no, invoice_date, company, amount, currency, voyage_id, shipment_id, is_backcharge, cost_allocations(amount)').gte('invoice_date', from).eq('is_backcharge', false));
  if (error) throw new Error(error.message);
  return data.map((c) => ({ ...c, left: Number(c.amount) - (c.cost_allocations ?? []).reduce((a: number, x: any) => a + Number(x.amount), 0) })).filter((c) => c.left > 0.01);
}
export async function loadHolidays(s: SupabaseClient, from: string, to: string): Promise<Set<string>> {
  const { data } = await s.from('hr_holidays').select('day').eq('half_day', false).gte('day', from).lte('day', to).limit(200);
  return new Set((data ?? []).map((d) => d.day as string));
}
