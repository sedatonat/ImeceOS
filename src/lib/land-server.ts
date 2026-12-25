import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Complaint, CStep, Front, Owner, Parcel, Talk, Vow } from './land';

const all = async <T>(q: () => any): Promise<T[]> => { const { data, error } = await fetchAll<T>(q); if (error) throw new Error(error.message); return data; };
const nums = <T extends Record<string, any>>(r: T, ...keys: (keyof T)[]): T => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, r[k] === null || r[k] === undefined ? null : Number(r[k])])) });
const of = <T>(s: SupabaseClient, table: string, cols: string, project?: string) => all<T>(() => { const q = s.from(table).select(cols); return project ? q.eq('project_id', project) : q; });

export const loadParcels = async (s: SupabaseClient, project?: string) => (await of<Parcel>(s, 'la_parcels', 'id, project_id, name, place, km_from, km_to, side, area_m2, used_as, how, state, expected_on, free_on, until_on, note', project)).map((p) => nums(p, 'km_from', 'km_to', 'area_m2'));
export const loadFronts = async (s: SupabaseClient, project?: string) => (await of<Front>(s, 'la_fronts', 'id, project_id, name, km_from, km_to, per_day, begins_on, at_km, at_on, closed_on, note', project)).map((f) => nums(f, 'km_from', 'km_to', 'per_day', 'at_km')).sort((a, b) => (a.closed_on ? 1 : 0) - (b.closed_on ? 1 : 0) || a.begins_on.localeCompare(b.begins_on) || a.name.localeCompare(b.name));
/** Owners by parcel; empty for whoever may not see them. */
export async function loadOwners(s: SupabaseClient, parcel?: string): Promise<Map<string, Owner[]>> {
  const rows = await all<Owner>(() => { const q = s.from('la_owners').select('id, parcel_id, name, phone, share, signed_on, note'); return parcel ? q.eq('parcel_id', parcel) : q; }), out = new Map<string, Owner[]>();
  for (const o of rows.sort((a, b) => a.name.localeCompare(b.name, 'tr'))) out.set(o.parcel_id, [...(out.get(o.parcel_id) ?? []), o]);
  return out;
}
export async function loadTalks(s: SupabaseClient, parcel: string): Promise<Talk[]> {
  const { data } = await s.from('la_talks').select('id, parcel_id, on_day, kind, mood, note, state, next_on, by_user').eq('parcel_id', parcel).order('on_day', { ascending: false }).order('created_at', { ascending: false }).order('id').limit(200);
  return (data ?? []) as Talk[];
}
export const loadVows = async (s: SupabaseClient, project?: string) => (await of<Vow>(s, 'la_promises', 'id, project_id, parcel_id, complaint_id, kind, what, amount, currency, due_on, who, done_on, done_note', project)).map((v) => nums(v, 'amount'));
export const loadComplaints = async (s: SupabaseClient, project?: string) => (await of<Complaint>(s, 'la_complaints', 'id, project_id, number, on_day, person, phone, parcel_id, km, place, kind, what, answer_by, state, answered_on, closed_on, owner_id, created_by', project)).map((c) => nums(c, 'km')).sort((a, b) => b.on_day.localeCompare(a.on_day) || b.number.localeCompare(a.number, 'tr', { numeric: true }));
export async function loadSteps(s: SupabaseClient, complaint: string): Promise<CStep[]> {
  const { data } = await s.from('la_complaint_steps').select('id, complaint_id, kind, on_day, note, by_user').eq('complaint_id', complaint).order('at', { ascending: false }).order('id').limit(200);
  return (data ?? []) as CStep[];
}
