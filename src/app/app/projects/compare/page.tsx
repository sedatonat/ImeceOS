import Link from 'next/link';
import { Empty, Section } from '@/components/ui';
import { fetchAll } from '@/lib/fetch-all';
import { byDelay, orderValue, progressOf } from '@/lib/project-360';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/supply-chain-server';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { ViewTabs, money, pct, points } from '../parts';

/** All active projects on one scale: actual against planned progress, most behind first. */
export default async function CompareProjects() {
  const { supabase } = await requireActive();
  const today = todayIst();
  const { data: sees } = await supabase.rpc('can_see_price');
  const [projects, schedules, pos] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('pl_schedules').select('project_id, created_at, pl_activities(id, weight, start_date, finish_date, bl_start, bl_finish, progress)').order('created_at').limit(200),
    sees === true ? fetchAll(() => supabase.from('v_po').select('id, job_no, status, currency, net_total, is_blanket').in('status', ['approved', 'closed'])) : Promise.resolve({ data: [] as any[], error: null }),
  ]);
  for (const r of [projects, schedules, pos]) if (r.error) throw new Error(r.error.message);
  const rows = byDelay((projects.data ?? []).map((p) => ({
    ...p, progress: progressOf(((schedules.data ?? []).find((s) => s.project_id === p.id)?.pl_activities ?? []) as any[], today), value: money(orderValue((pos.data ?? []).filter((o: any) => o.job_no === p.job_no))),
  })));
  const known = rows.filter((r) => r.progress), behind = known.filter((r) => r.progress!.diff < 0).length;
  return (
    <div>
      <PageTitle title={tx('Project 360')} sub={tx('Which project is behind its plan, and by how much?')}>{rows[0] && <ViewTabs one={rows[0].id} all />}</PageTitle>
      {!rows.length ? <div className="p-6"><Empty title={tx('No active projects')} action={<Link href="/app/projects" className="btn-gold">{tx('Projects')}</Link>} /></div> : (
        <div className="space-y-5 p-4 sm:p-6">
          {known.length > 0 && <section className="card ink p-5"><h2 className="text-[18px] font-semibold leading-snug">{behind ? tx('{n} of {all} projects are behind their plan; {name} is furthest behind', { n: behind, all: known.length, name: known[0].name }) : tx('No project is behind its plan')}</h2></section>}
          <Section title={tx('Projects against their plan')} sub={tx('Full dot: actual. Empty dot: planned for today.')} pad={false}>
            <ul className="divide-y divide-border/70">{rows.map((r) => (
              <li key={r.id}><Link href={`/app/projects/${r.id}`} className="grid grid-cols-[minmax(0,1fr)_64px] items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-gold/5 md:grid-cols-[260px_minmax(0,1fr)_64px]">
                <span className="min-w-0"><b className="block truncate text-[14px] font-semibold">{r.name}</b><span className="block text-[12px] text-muted">{[r.job_no, ...r.value].join(', ')}</span></span>
                {r.progress ? (
                  <>
                    <span className="relative order-last col-span-2 mx-2 h-6 md:order-none md:col-span-1" role="img" aria-label={tx('Actual {a}, planned {p}', { a: pct(r.progress.actual), p: pct(r.progress.planned) })} title={tx('Actual {a}, planned {p}', { a: pct(r.progress.actual), p: pct(r.progress.planned) })}>
                      <span className="absolute inset-x-0 top-[11px] h-0.5 bg-border" />
                      <span className={`absolute top-2 h-2 opacity-35 ${r.progress.diff < 0 ? 'bg-danger' : 'bg-ok'}`} style={{ left: `${Math.min(r.progress.actual, r.progress.planned)}%`, width: `${Math.abs(r.progress.actual - r.progress.planned)}%` }} />
                      <span className="absolute top-1 h-4 w-4 -translate-x-1/2 rounded-full border-[3px] border-muted bg-surface" style={{ left: `${r.progress.planned}%` }} />
                      <span className="absolute top-1 h-4 w-4 -translate-x-1/2 rounded-full bg-gold" style={{ left: `${r.progress.actual}%` }} />
                    </span>
                    <b className={`text-end text-[16px] font-semibold tabular-nums ${r.progress.diff < 0 ? 'text-danger' : 'text-ok'}`}>{points(r.progress.diff)}</b>
                  </>
                ) : <span className="col-span-2 text-[12px] text-muted md:col-span-2">{tx('No work schedule loaded')}</span>}
              </Link></li>))}</ul>
          </Section>
        </div>)}
    </div>
  );
}
