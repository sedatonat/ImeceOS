import Link from 'next/link';
import { CloudSnow, Clock, HardHat, NotebookPen } from 'lucide-react';
import { Empty, Pill, Section, Stat, StatGrid } from '@/components/ui';
import { fmtDate, fmtNum } from '@/lib/format';
import { REGS } from '@/lib/registers';
import { addDays } from '@/lib/schedule';
import { requireActive } from '@/lib/session';
import { badWeather, shownDay, siteRows, trades, type SiteRow } from '@/lib/site-centre';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';

const pct = (n: number) => tx('{n}%', { n: fmtNum(n, 1) });
const degrees = (r: SiteRow) => (r.report?.temp_min != null && r.report.temp_max != null ? `${fmtNum(r.report.temp_min, 0)} / ${fmtNum(r.report.temp_max, 0)}°` : '');
const links = (id: string) => ({ late: `/app/planning/lookahead?p=${id}`, ncr: `/app/site/ncr?p=${id}`, walk: `/app/site/yuruyus?p=${id}`, permits: `/app/site/permits?p=${id}&s=open` });

/** All sites on one day: people, weather, daily report, late work, open findings. ?v=b: list with one site in detail. */
export default async function SiteCentre(props: { searchParams: Promise<{ v?: string; p?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), from = addDays(today, -6);
  const [projects, sheets, reports, schedules, ncr, walks, permits] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('timesheets').select('project_id, work_date, trade, headcount').gte('work_date', from).lte('work_date', today).limit(5000),
    supabase.from('daily_reports').select('id, project_id, report_date, weather, temp_min, temp_max, work_stopped_hours, status').gte('report_date', from).lte('report_date', today).limit(1000),
    supabase.from('pl_schedules').select('project_id, created_at, pl_activities(id, weight, start_date, finish_date, bl_start, bl_finish, progress)').order('created_at').limit(200),
    supabase.from('ncr').select('project_id, due_date').not('status', 'in', '(closed,void)').limit(1000),
    supabase.from('walkdowns').select('project_id, due_date').not('status', 'in', '(closed,void)').limit(1000),
    supabase.from('work_permits').select('project_id, valid_to').eq('status', 'open').limit(1000),
  ]);
  for (const r of [projects, sheets, reports, schedules, ncr, walks, permits]) if (r.error) throw new Error(r.error.message);
  const seen = new Set<string>(); // the first schedule of a project is its main one, as on the schedule page
  const acts = (schedules.data ?? []).filter((s) => !seen.has(s.project_id) && !!seen.add(s.project_id)).flatMap((s: any) => s.pl_activities.map((a: any) => ({ ...a, project_id: s.project_id })));
  const S = (sheets.data ?? []) as any[], day = shownDay(S, today);
  const rows = siteRows({ projects: projects.data ?? [], sheets: S, reports: (reports.data ?? []) as any[], acts, ncr: ncr.data ?? [], walks: walks.data ?? [], permits: permits.data ?? [] }, day, today, new Date().toISOString());
  const b = sp.v === 'b', cur = rows.find((r) => r.id === sp.p) ?? [...rows].sort((x, y) => y.people - x.people)[0];
  const sum = (f: (r: SiteRow) => number) => rows.reduce((a, r) => a + f(r), 0), bad = rows.filter((r) => badWeather(r.report)), inn = rows.filter((r) => r.report).length;
  const tradeName = new Map(REGS.find((r) => r.key === 'puantaj')?.fields.find((f) => f.key === 'trade')?.options ?? []);
  const crews = cur ? trades(S, b ? cur.id : undefined) : [];
  const tab = (v: string, label: string) => { const on = (v === 'b') === b; return <Link key={v} href={v === 'b' ? '?v=b' : '?'} aria-current={on ? 'page' : undefined} className={on ? 'btn-gold' : 'btn-ghost'}>{label}</Link>; };
  return (
    <div>
      <PageTitle title={tx('Site centre')} sub={day === today ? fmtDate(day) : tx('Last day with timesheets: {d}', { d: fmtDate(day) })}>
        {tab('a', tx('Site cards'))}{tab('b', tx('List and detail'))}
        <Link href="/phone" className="btn-ghost">{tx('On site, from the phone')}</Link>
        <Link href="/app/site/daily" className="btn-ghost">{tx('Daily report')}</Link>
      </PageTitle>
      {!rows.length ? <div className="p-6"><Empty title={tx('No site has worked in the last 7 days')} text={tx('Sites appear here once a timesheet or a daily report is entered.')} action={<Link href="/app/site/puantaj?yeni=1" className="btn-gold">{tx('Enter timesheet')}</Link>} /></div> : (
        <div className="space-y-5 p-4 sm:p-6">
          <StatGrid cols={4}>
            <Stat label={tx('People on site')} value={fmtNum(sum((r) => r.people), 0)} sub={tx('{n} sites, from timesheets', { n: rows.length })} icon={HardHat} href="/app/site/puantaj" />
            <Stat label={tx('Daily reports in')} value={`${inn} / ${rows.length}`} sub={inn === rows.length ? tx('every working site') : tx('missing: {s}', { s: rows.filter((r) => !r.report).map((r) => r.name).join(', ') })} tone={inn === rows.length ? 'ok' : 'warn'} icon={NotebookPen} href="/app/site/daily" />
            <Stat label={tx('Late activities')} value={sum((r) => r.late)} sub={tx('past their finish date in the schedule')} tone={sum((r) => r.late) ? 'danger' : 'ok'} icon={Clock} href="/app/planning/lookahead" />
            <Stat label={tx('Weather warnings')} value={bad.length} sub={bad.length ? bad.map((r) => r.name).join(', ') : tx('no snow, storm, hard frost or extreme heat')} tone={bad.length ? 'warn' : 'ok'} icon={CloudSnow} />
          </StatGrid>
          {!b ? (
            <>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-4">{rows.map((r) => <SiteCard key={r.id} r={r} />)}</div>
              <Crews title={tx('Crews of the last 7 days')} rows={crews} name={tradeName} />
            </>
          ) : (
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
              <Section title={tx('Sites')} sub={tx('Choose a site to see its detail.')} pad={false}>
                <div className="overflow-x-auto"><table className="tbl min-w-full">
                  <thead><tr><th>{tx('Site')}</th><th className="!text-end">{tx('People')}</th><th>{tx('Weather')}</th><th className="!text-end">{tx('Late')}</th><th className="!text-end">NCR</th><th className="!text-end">{tx('Findings')}</th><th className="!text-end">{tx('Permits')}</th></tr></thead>
                  <tbody>{rows.map((r) => (
                    <tr key={r.id} className={r.id === cur.id ? 'bg-gold/10' : ''}>
                      <td><Link href={`?v=b&p=${r.id}`} scroll={false} aria-current={r.id === cur.id ? 'true' : undefined} className="block py-1 font-medium hover:text-gold">{r.name}</Link></td>
                      <td className="num text-end font-semibold">{fmtNum(r.people, 0)}</td><td className={`whitespace-nowrap ${badWeather(r.report) ? 'text-warn' : ''}`}>{r.report?.weather ?? '—'}</td>
                      <td className={`num text-end ${r.late > 5 ? 'font-semibold text-danger' : ''}`}>{r.late}</td><td className="num text-end">{r.ncr}</td><td className="num text-end">{r.walk}</td><td className={`num text-end ${r.permitsExpired ? 'text-danger' : ''}`}>{r.permits}</td>
                    </tr>))}</tbody>
                </table></div>
              </Section>
              <div className="space-y-5"><SiteCard r={cur} ink /><Crews title={tx('Crews of the last 7 days')} rows={crews} name={tradeName} /></div>
            </div>)}
        </div>)}
    </div>
  );
}

function SiteCard({ r, ink }: { r: SiteRow; ink?: boolean }) {
  const l = links(r.id), chip = 'rounded-full focus-visible:outline-2';
  return (
    <section className={`card flex flex-col p-4 ${ink || badWeather(r.report) ? 'ink' : ''}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1"><h2 className="text-[15px] font-semibold leading-tight"><Link href={`/app/projects/${r.id}`} className="hover:text-gold">{r.name}</Link></h2>
          <p className="mt-0.5 text-[12px] text-muted">{[r.job, r.report?.weather, degrees(r)].filter(Boolean).join(', ')}</p></div>
        <p className="text-end"><b className="block text-[26px] font-semibold leading-none tabular-nums">{fmtNum(r.people, 0)}</b><span className="text-[12px] text-muted">{tx('people')}</span></p>
      </div>
      <div className="my-4 flex-1">{r.actual === null || r.planned === null ? <p className="text-[12px] text-muted">{tx('No work schedule loaded')}</p> : (
        <>
          <div className="track relative h-3 overflow-hidden rounded-full" role="img" aria-label={tx('Actual {a}, planned {p}', { a: pct(r.actual), p: pct(r.planned) })}><span className="absolute inset-y-0 start-0 bg-muted/45" style={{ width: `${r.planned}%` }} /><span className="absolute inset-y-0 start-0 bg-gold" style={{ width: `${r.actual}%` }} /></div>
          <p className="mt-1.5 text-[12px] text-muted">{tx('Actual {a}, planned {p}', { a: pct(r.actual), p: pct(r.planned) })}</p>
        </>)}</div>
      <div className="flex flex-wrap gap-1.5">
        {r.late ? <Link href={l.late} className={chip}><Pill tone="danger">{tx('{n} late activities', { n: r.late })}</Pill></Link> : r.actual !== null && <Pill tone="ok">{tx('No delay')}</Pill>}
        <Link href={l.ncr} className={chip}><Pill>{tx('{n} open NCR', { n: r.ncr })}</Pill></Link>
        <Link href={l.walk} className={chip}><Pill tone={r.walkLate ? 'warn' : 'muted'}>{tx('{n} walk findings', { n: r.walk })}</Pill></Link>
        <Link href={l.permits} className={chip}><Pill tone={r.permitsExpired ? 'danger' : 'muted'}>{r.permitsExpired ? tx('{n} permits, {x} expired', { n: r.permits, x: r.permitsExpired }) : tx('{n} open permits', { n: r.permits })}</Pill></Link>
        {r.report ? <Link href={`/app/site/daily/${r.report.id}`} className={chip}><Pill tone="ok">{tx('Report in')}</Pill></Link> : <Link href="/app/site/daily" className={chip}><Pill tone="warn">{tx('No report yet')}</Pill></Link>}
      </div>
    </section>
  );
}

function Crews({ title, rows, name }: { title: string; rows: { trade: string; n: number }[]; name: Map<string, string> }) {
  const max = rows[0]?.n || 1;
  return (
    <Section title={title} sub={tx('man-days')}>
      {!rows.length ? <Empty compact title={tx('No timesheets')} /> : <ul className="space-y-2.5 text-[13px]">{rows.map((t) => (
        <li key={t.trade} className="grid grid-cols-[130px_minmax(0,1fr)_56px] items-center gap-3"><span className="truncate">{name.get(t.trade) ?? (t.trade === 'general' ? tx('General worker') : t.trade || '—')}</span>
          <span className="track h-2.5 overflow-hidden rounded-full"><span className="block h-full bg-gold" style={{ width: `${(t.n / max) * 100}%` }} /></span><b className="text-end font-semibold tabular-nums">{fmtNum(t.n, 0)}</b></li>))}</ul>}
    </Section>
  );
}
