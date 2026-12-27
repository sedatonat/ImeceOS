import type { Activity, Pledge } from '@/lib/lookahead';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/day';
import Lookahead from './Lookahead';

/** One project at a time: the work of the next six weeks, what holds it, and what was promised. */
export default async function Page(props: { searchParams: Promise<{ p?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const can = (k: string) => supabase.rpc('has_perm', { p_org: org, p_key: k }).then((r) => !!r.data);
  const [{ data: schedules }, canClear, canPromise] = await Promise.all([
    supabase.from('pl_schedules').select('id, name, created_at, projects!inner(id, job_no, name, is_active)').order('created_at').limit(500),
    can('saha.pl_constraints.change'), can('saha.pl_commitments.change'),
  ]);
  const seen = new Set<string>(); // the first schedule of a project is its main one, as on the schedule page
  const projects = (schedules ?? []).map((s: any) => ({ id: s.projects.id as string, job: s.projects.job_no as string, name: s.projects.name as string, active: !!s.projects.is_active, schedule: s.id as string }))
    .filter((p) => !seen.has(p.id) && !!seen.add(p.id)).sort((a, b) => Number(b.active) - Number(a.active) || a.job.localeCompare(b.job));
  const cur = projects.find((p) => p.id === sp.p) ?? projects[0];
  const { data, error } = cur ? await supabase.rpc('pl_lookahead', { p_schedule: cur.schedule }) : { data: null, error: null };
  if (error) throw new Error(error.message);
  const d = (data ?? { activities: [], commitments: [] }) as { activities: Activity[]; commitments: Pledge[] };
  return <Lookahead key={cur?.id} projects={projects} current={cur?.id ?? ''} activities={d.activities} pledges={d.commitments} today={todayIst()} canClear={canClear} canPromise={canPromise} />;
}
