import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Move, Permit, PermitSet } from './permits';

const all = async <T>(q: () => any): Promise<T[]> => { const { data, error } = await fetchAll<T>(q); if (error) throw new Error(error.message); return data; };
export const loadSets = async (s: SupabaseClient, project?: string) => (await all<PermitSet>(() => { const q = s.from('cm_permit_sets').select('id, project_id, title, target_on, note'); return project ? q.eq('project_id', project) : q; })).sort((a, b) => (a.target_on ?? '9').localeCompare(b.target_on ?? '9') || a.title.localeCompare(b.title, 'tr', { numeric: true }));
/** The papers of every list, by list. */
export async function loadPermits(s: SupabaseClient): Promise<Map<string, Permit[]>> {
  const out = new Map<string, Permit[]>();
  for (const p of await all<Permit>(() => s.from('cm_permits').select('id, set_id, sort, title, office, days, after, asked_on, returned_on, got_on, ref_no, owner_id, note'))) out.set(p.set_id, [...(out.get(p.set_id) ?? []), { ...p, after: p.after ?? [] }]);
  return out;
}
export async function loadMoves(s: SupabaseClient, permit: string): Promise<Move[]> {
  const { data } = await s.from('cm_permit_moves').select('id, permit_id, kind, on_day, note, by_user').eq('permit_id', permit).order('at', { ascending: false }).order('id').limit(100);
  return (data ?? []) as Move[];
}
