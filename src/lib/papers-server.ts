// Reads the training table (0168).
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Paper, PaperGap, PaperPerson, Training } from './papers';

const must = <T,>(r: { data: unknown; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return (r.data ?? []) as T; };
export const loadPapers = async (s: SupabaseClient, all = false): Promise<Paper[]> => { let q = s.from('hr_papers').select('id, name, kind, months, lead_days, scope, titles, is_active').order('kind', { ascending: false }).order('created_at').order('id'); if (!all) q = q.eq('is_active', true); return must<Paper[]>(await q); };
export const loadGaps = async (s: SupabaseClient) => must<PaperGap[]>(await s.rpc('hr_paper_gaps').limit(1000));
export const loadPaperPeople = async (s: SupabaseClient, project: string | null, paper: string | null, gaps: boolean): Promise<PaperPerson[]> => { const { data, error } = await fetchAll(() => s.rpc('hr_paper_people', { p_project: project, p_paper: paper, p_gaps: gaps }), null); if (error) throw new Error(error.message); return data as PaperPerson[]; };
export type NoRule = { name: string; people: number; titles: string[]; months: number | null };
export const loadNoRule = async (s: SupabaseClient) => must<NoRule[]>(await s.rpc('hr_paper_names'));

const T = 'id, paper_id, project_id, day, place, trainer, seats, note, held_on, dropped_on, hr_training_people(employee_id, came)';
const row = (t: any): Training => ({ ...t, people: t.hr_training_people ?? [] });
/** Open trainings and those of the last weeks, the next one first. */
export async function loadTrainings(s: SupabaseClient, from: string): Promise<Training[]> {
  const { data, error } = await fetchAll(() => s.from('hr_trainings').select(T).or(`and(held_on.is.null,dropped_on.is.null),day.gte.${from}`));
  if (error) throw new Error(error.message);
  return (data as any[]).map(row).sort((a, b) => a.day.localeCompare(b.day) || (a.id < b.id ? -1 : 1));
}
export async function loadTraining(s: SupabaseClient, id: string): Promise<Training | null> { const { data } = await s.from('hr_trainings').select(T).eq('id', id).maybeSingle(); return data ? row(data) : null; }
/** Names of employees for a list of ids. */
export async function employeeNames(s: SupabaseClient, ids: string[]) {
  const out = new Map<string, { name: string; title: string | null; reg_no: string }>();
  for (let i = 0; i < ids.length; i += 150) for (const e of must<any[]>(await s.from('hr_employees').select('id, first_name, last_name, title, reg_no').in('id', ids.slice(i, i + 150)))) out.set(e.id, { name: `${e.first_name} ${e.last_name}`, title: e.title, reg_no: e.reg_no });
  return out;
}
