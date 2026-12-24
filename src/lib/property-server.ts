import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import { loadProjects } from './design-server';
import { DEFAULTS, unitName, type BoardRow, type Building, type Deal, type Expected, type Line, type Method, type Money, type Rate, type Settings, type Unit } from './property';

const all = async <T>(q: () => any, key = 'id'): Promise<T[]> => { const { data, error } = await fetchAll<T>(q, key); if (error) throw new Error(error.message); return data; };
const nums = <T extends Record<string, any>>(r: T, keys: (keyof T)[]): T => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, r[k] === null || r[k] === undefined ? null : Number(r[k])])) });

export async function loadBuildings(s: SupabaseClient) {
  const list = await all<Building>(() => s.from('re_buildings').select('id, name, kind, place, country, currency, project_id, occupancy_on, manager_id, note, is_active'));
  list.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return { list, live: list.filter((b) => b.is_active), of: (id?: string | null) => list.find((b) => b.id === id) ?? null };
}
export type Buildings = Awaited<ReturnType<typeof loadBuildings>>;
export async function loadUnits(s: SupabaseClient, building?: string) {
  const rows = await all<Unit>(() => { const q = s.from('re_units').select('id, building_id, block, floor, code, kind, layout, gross_m2, net_m2, side, offer, list_price, list_rent, free_since, note'); return building ? q.eq('building_id', building) : q; });
  return rows.map((u) => nums(u, ['gross_m2', 'net_m2', 'list_price', 'list_rent']));
}
export const loadBoard = (s: SupabaseClient, building?: string) => all<BoardRow>(() => s.rpc('re_board', { p_building: building ?? null }), 'unit_id');

const DEAL = 'id, unit_id, kind, number, person, phone, email, party_id, vendor_id, signed_on, amount, currency, vat_pct, seller_id, note, list_amount, allowed_by, prepaid, promised_on, handed_on, deed_on, start_on, end_on, pay_day, deposit, deposit_by, raise_by, raise_pct, raised_on, notice_on, leave_on, status, closed_on, close_reason, refund, refund_by, refunded_on';
/** Empty for people who may not see buyers and tenants. */
export async function loadDeals(s: SupabaseClient, kind?: 'sale' | 'lease') {
  const rows = await all<Deal>(() => { const q = s.from('re_deals').select(DEAL); return kind ? q.eq('kind', kind) : q; });
  return rows.map((d) => nums(d, ['amount', 'vat_pct', 'list_amount', 'deposit', 'raise_pct', 'refund'])) as Deal[];
}
export async function loadMoney(s: SupabaseClient, deal?: string): Promise<Map<string, Money>> {
  const rows = await all<Money>(() => s.rpc('re_state', { p_deal: deal ?? null }), 'deal_id');
  return new Map(rows.map((r) => [r.deal_id, nums(r, ['total', 'due_now', 'received', 'late', 'late_n', 'next_amount', 'in_week', 'in_month', 'month_n']) as Money]));
}
export async function loadLines(s: SupabaseClient, deal: string): Promise<Line[]> {
  const { data, error } = await s.rpc('re_lines', { p_deal: deal });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Line[]).map((l) => nums(l, ['amount', 'open']) as Line);
}
export type Receipt = { id: string; deal_id: string; received_on: string; amount: number; method: Method; note: string | null; receipt_id: string | null; claim_id: string | null; cancelled_on: string | null; cancel_reason: string | null };
export const loadReceipts = async (s: SupabaseClient, o: { deal?: string; from?: string }) =>
  (await all<Receipt>(() => { let q = s.from('re_receipts').select('id, deal_id, received_on, amount, method, note, receipt_id, claim_id, cancelled_on, cancel_reason'); if (o.deal) q = q.eq('deal_id', o.deal); if (o.from) q = q.gte('received_on', o.from); return q; })).map((r) => nums(r, ['amount']) as Receipt).sort((a, b) => b.received_on.localeCompare(a.received_on));
export type Call = { id: string; deal_id: string; called_on: string; promise_on: string | null; note: string | null; created_by: string | null };
export const loadCalls = async (s: SupabaseClient, deal?: string) => (await all<Call>(() => { const q = s.from('re_calls').select('id, deal_id, called_on, promise_on, note, created_by'); return deal ? q.eq('deal_id', deal) : q; })).sort((a, b) => b.called_on.localeCompare(a.called_on));
export type RentStep = { id: string; from_on: string; old_amount: number | null; amount: number; cap: number | null; note: string | null };
export const loadSteps = async (s: SupabaseClient, deal: string) => (await all<RentStep>(() => s.from('re_rent_steps').select('id, from_on, old_amount, amount, cap, note').eq('deal_id', deal))).map((r) => nums(r, ['old_amount', 'amount', 'cap']) as RentStep).sort((a, b) => b.from_on.localeCompare(a.from_on));
export const loadRates = async (s: SupabaseClient) => (await all<Rate>(() => s.from('re_rates').select('country, month, pct, source').order('country'), 'month')).map((r) => nums(r, ['pct']) as Rate).sort((a, b) => b.month.localeCompare(a.month));
export async function loadSettings(s: SupabaseClient): Promise<Settings> {
  const { data } = await s.from('re_settings').select('max_discount, hold_days, withdraw_days, delivery_months, refund_days, deposit_months, keep_steps, books_from, cash_account_id').maybeSingle();
  return data ? ({ ...DEFAULTS, ...nums(data as any, ['max_discount', 'hold_days', 'withdraw_days', 'delivery_months', 'refund_days', 'deposit_months']) } as Settings) : DEFAULTS;
}
export async function loadExpected(s: SupabaseClient): Promise<Expected[]> {
  const { data, error } = await s.rpc('re_expected');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Expected[]).map((r) => nums(r, ['amount', 'n']) as Expected);
}
/** The bank and cash accounts a payment can come into; empty for people who may not enter payments. */
export const loadCash = async (s: SupabaseClient) => { const { data } = await s.rpc('re_cash'); return (data ?? []) as { id: string; name: string; currency: string }[]; };
/** When the site that builds a flat will finish, by its own work programme. */
export async function loadFinish(s: SupabaseClient): Promise<Map<string, string>> {
  const { data } = await s.rpc('ct_forecast');
  return new Map(((data ?? []) as { project_id: string; finish: string | null }[]).filter((r) => r.finish).map((r) => [r.project_id, r.finish!.slice(0, 10)]));
}
/** Units and buildings by id, to name a deal: "Göksu Evleri · A-12". */
export async function loadNames(s: SupabaseClient) {
  const [buildings, units] = await Promise.all([loadBuildings(s), loadUnits(s)]), by = new Map(units.map((u) => [u.id, u]));
  return { buildings, units, unit: (id: string) => by.get(id) ?? null, building: (id: string) => buildings.of(by.get(id)?.building_id), name: (id: string) => { const u = by.get(id); return u ? `${buildings.of(u.building_id)?.name ?? ''} · ${unitName(u)}` : '—'; } };
}
export { loadProjects };
