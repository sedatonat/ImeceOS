import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Machine, Stay, StayItem, StayMove } from './stays';

const all = async <T>(q: () => any): Promise<T[]> => { const { data, error } = await fetchAll<T>(q); if (error) throw new Error(error.message); return data; };
export const loadStays = async (s: SupabaseClient, project?: string) => (await all<Stay>(() => { const q = s.from('lg_stays').select('id, project_id, number, title, point, in_on, until_on, deposit, currency, asked_on, asked_until, closed_on, outcome, consignment_id, owner_id, note'); return project ? q.eq('project_id', project) : q; })).map((x) => ({ ...x, deposit: x.deposit === null ? null : Number(x.deposit) })).sort((a, b) => (a.closed_on ? 1 : 0) - (b.closed_on ? 1 : 0) || (a.closed_on ? b.closed_on!.localeCompare(a.closed_on) : a.until_on.localeCompare(b.until_on)) || a.number.localeCompare(b.number));
export const loadItems = (s: SupabaseClient) => all<StayItem>(() => s.from('lg_stay_items').select('id, stay_id, asset_id, what, out_on'));
export async function loadStayMoves(s: SupabaseClient, stay: string): Promise<StayMove[]> {
  const { data } = await s.from('lg_stay_moves').select('id, stay_id, kind, on_day, until_on, ref_no, note, by_user').eq('stay_id', stay).order('at', { ascending: false }).order('id').limit(100);
  return (data ?? []) as StayMove[];
}
/** Our own machines; a hired one is the business of its owner. */
export const loadOwnMachines = (s: SupabaseClient) => all<Machine>(() => s.from('eq_assets').select('id, code, name, project_id').eq('ownership', 'OWN'));
/** Sites outside the home country. The home country is the one most projects lie in. */
export async function loadAbroad(s: SupabaseClient): Promise<Map<string, string>> {
  const { data } = await s.from('projects').select('id, country').order('id').limit(1000), n = new Map<string, number>();
  for (const p of data ?? []) if (p.country) n.set(p.country, (n.get(p.country) ?? 0) + 1);
  const home = [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  return new Map((data ?? []).filter((p) => p.country && p.country !== home).map((p) => [p.id as string, p.country as string]));
}
export type OldPaper = { id: string; number: string; until: string; consignment: string; voyage_id: string | null };
/** Permits that stand only in the customs record of a consignment. */
export async function loadOldPapers(s: SupabaseClient): Promise<OldPaper[]> {
  const rows = await all<any>(() => s.from('customs').select('id, declaration_no, expiration_date, consignments(number, voyage_id)').not('expiration_date', 'is', null).is('at_out', null));
  return rows.map((c) => ({ id: c.id, number: c.declaration_no ?? c.consignments?.number ?? '—', until: c.expiration_date, consignment: c.consignments?.number ?? '', voyage_id: c.consignments?.voyage_id ?? null })).sort((a, b) => a.until.localeCompare(b.until) || a.number.localeCompare(b.number));
}
