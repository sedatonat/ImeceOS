// Reads the rotation of the sites (0168).
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { RotationPerson, RotationRule, RotationSite, RotationTab } from './rotation';

export async function loadRotationSites(s: SupabaseClient): Promise<RotationSite[]> { const { data, error } = await s.rpc('hr_rotation_sites'); if (error) throw new Error(error.message); return (data ?? []) as RotationSite[]; }
export async function loadRotationRules(s: SupabaseClient): Promise<RotationRule[]> { const { data } = await s.from('hr_rotations').select('project_id, weeks_on, days_home, who, ticket_days, permit_days').order('project_id'); return (data ?? []) as RotationRule[]; }
export async function loadRotationPeople(s: SupabaseClient, project: string | null, tab: RotationTab): Promise<RotationPerson[]> {
  const { data, error } = await fetchAll(() => s.rpc('hr_rotation_people', { p_project: project, p_tab: tab, p_employee: null }), null);
  if (error) throw new Error(error.message);
  return data as RotationPerson[];
}
export async function loadRotationPerson(s: SupabaseClient, employee: string): Promise<RotationPerson | null> { const { data, error } = await s.rpc('hr_rotation_people', { p_project: null, p_tab: 'all', p_employee: employee }); if (error) throw new Error(error.message); return ((data ?? []) as RotationPerson[])[0] ?? null; }
/** People of the same site who can do the job meanwhile: the same job title first. */
export async function loadCovers(s: SupabaseClient, project: string, title: string | null, not: string): Promise<{ id: string; name: string }[]> {
  let q = s.from('hr_employees').select('id, first_name, last_name').eq('project_id', project).neq('id', not).is('exit_completed_at', null).order('first_name').order('id').limit(400);
  if (title) q = q.eq('title', title);
  const { data } = await q;
  return (data ?? []).map((e) => ({ id: e.id as string, name: `${e.first_name} ${e.last_name}` }));
}
