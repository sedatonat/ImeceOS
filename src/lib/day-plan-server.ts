// Reads the plans of a site day (0168).
import type { SupabaseClient } from '@supabase/supabase-js';
import { hhmm, type DayFacts, type PlanRow } from './day-plan';

export type DaySite = { project_id: string; plan_id: string | null; sent_at: string | null; crews: number; people: number; known_crews: number; known_people: number; last_day: string | null };
export type DayPlan = { id: string; day: string; note: string | null; sent_at: string | null; updated_at: string; updated_by: string | null; created_by: string | null; rows: PlanRow[] };

export const loadFacts = async (s: SupabaseClient, project: string, day: string): Promise<DayFacts> => { const { data, error } = await s.rpc('st_day_facts', { p_project: project, p_day: day }); if (error) throw new Error(error.message); return data as DayFacts; };
export const loadDaySites = async (s: SupabaseClient, day: string): Promise<DaySite[]> => { const { data, error } = await s.rpc('st_day_sites', { p_day: day }); if (error) throw new Error(error.message); return (data ?? []) as DaySite[]; };
/** The next day a site works, counted from a day. */
export const nextDay = async (s: SupabaseClient, day: string) => ((await s.rpc('st_next_day', { p_day: day })).data as string | null) ?? day;

const PLAN = 'id, day, note, sent_at, updated_at, updated_by, created_by, st_day_plan_lines(crew, people, work, place, activity_id, from_time, to_time, permit, asset_ids, sort, id)';
const plan = (p: any): DayPlan => ({ id: p.id, day: p.day, note: p.note, sent_at: p.sent_at, updated_at: p.updated_at, updated_by: p.updated_by, created_by: p.created_by,
  rows: [...(p.st_day_plan_lines ?? [])].sort((a, b) => a.sort - b.sort || (a.id < b.id ? -1 : 1)).map((l) => ({ crew: l.crew, people: l.people, work: l.work ?? '', place: l.place ?? '', activity: l.activity_id, from: hhmm(l.from_time), to: hhmm(l.to_time), permit: l.permit ?? '', assets: l.asset_ids ?? [] })) });
export async function loadPlan(s: SupabaseClient, project: string, day: string): Promise<DayPlan | null> {
  const { data, error } = await s.from('st_day_plans').select(PLAN).eq('project_id', project).eq('day', day).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? plan(data) : null;
}
/** The last plan before a day, at most a week old: a new plan takes over its rows. */
export async function planBefore(s: SupabaseClient, project: string, day: string, from: string): Promise<DayPlan | null> {
  const { data } = await s.from('st_day_plans').select(PLAN).eq('project_id', project).lt('day', day).gte('day', from).order('day', { ascending: false }).limit(1).maybeSingle();
  return data ? plan(data) : null;
}
