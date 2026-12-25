import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Check, Scaffold } from './scaffolds';

const COLS = 'id, project_id, number, kind, title, location_id, vendor_id, height_m, max_kg, drawn, drawn_by, drawn_on, every_days, contact, status, handed_on, next_on, strike_on, gone_on, token, note';
export async function loadScaffolds(s: SupabaseClient, project?: string): Promise<Scaffold[]> {
  const { data, error } = await fetchAll<Scaffold>(() => { const q = s.from('hse_scaffolds').select(COLS); return project ? q.eq('project_id', project) : q; });
  if (error) throw new Error(error.message);
  return data.map((x) => ({ ...x, height_m: x.height_m === null ? null : Number(x.height_m) }));
}
export async function loadChecks(s: SupabaseClient, from: string, scaffold?: string): Promise<Check[]> {
  const { data, error } = await fetchAll<Check>(() => { const q = s.from('hse_scaffold_checks').select('id, scaffold_id, kind, on_day, ok, failed, remark, person, created_at').gte('on_day', from); return scaffold ? q.eq('scaffold_id', scaffold) : q; });
  if (error) throw new Error(error.message);
  return data.sort((a, b) => b.on_day.localeCompare(a.on_day) || b.created_at.localeCompare(a.created_at));
}
