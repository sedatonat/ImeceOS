import Link from 'next/link';
import { Clock, CloudOff, Ruler, Scale } from 'lucide-react';
import DateField from '@/components/DateField';
import { Bar, Empty, Pill, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addDays } from '@/lib/claims';
import { loadProjects } from '@/lib/design-server';
import { loadVendors } from '@/lib/completions-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { REASON, REASONS } from '@/lib/lookahead';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { balance, lastDays, sumDay, topReasons, verdict } from '@/lib/site-day';
import { lastSiteDay, loadHourCosts, loadJobs, loadLost, loadResults, loadSiteDays } from '@/lib/site-day-server';
import { todayIst } from '@/lib/supply-chain-server';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { ProjectPick } from '../../contracts/parts';
import { saveDay } from './actions';
import { Days, signed, TONE } from './parts';

type SP = { p?: string; d?: string };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Every morning: did the work that was finished yesterday take the hours it should have taken? One figure per crew, written with the daily report. */
export default async function ResultPage({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), today = todayIst(), projects = await loadProjects(supabase), project = projects.of(sp.p);
  const day = sp.d && DAY.test(sp.d) && sp.d <= today ? sp.d : await lastSiteDay(supabase, today, project?.id);
  const Head = ({ children }: { children?: React.ReactNode }) => <PageTitle title={day === addDays(today, -1) ? tx('The result of yesterday') : tx('The result of {d}', { d: fmtDay(day) })} sub={tx('Hours the finished work should have taken, against the hours that were spent')}>
    <ProjectPick list={projects.live} cur={project?.id}><DateField name="d" defaultValue={day} max={today} aria-label={tx('Day')} className="input !w-36" /></ProjectPick>{children}</PageTitle>;
  return project ? <Site {...{ supabase, project, day, today, Head }} /> : <All {...{ supabase, projects, day, Head }} />;
}

type HeadType = (p: { children?: React.ReactNode }) => JSX.Element;
type Client = Awaited<ReturnType<typeof requireActive>>['supabase'];

async function All({ supabase, projects, day, Head }: { supabase: Client; projects: Awaited<ReturnType<typeof loadProjects>>; day: string; Head: HeadType }) {
  const [days, lost, costs] = await Promise.all([loadSiteDays(supabase, addDays(day, -13), day), loadLost(supabase, addDays(day, -29), day), loadHourCosts(supabase)]);
  const sites = [...new Set(days.map((d) => d.project_id))].map((id) => ({ id, p: projects.of(id), now: days.find((d) => d.project_id === id && d.work_date === day) ?? null, days: lastDays(day, 14).map((x) => { const d = days.find((y) => y.project_id === id && y.work_date === x); return { day: x, earned: d?.measured_crews ? d.earned : null, spent: d?.measured_crews ? d.measured : d?.spent ?? 0 }; }) }))
    .sort((a, b) => (a.now?.measured_crews ? a.now.earned - a.now.measured : 1e9) - (b.now?.measured_crews ? b.now.earned - b.now.measured : 1e9) || (a.p?.job_no ?? '').localeCompare(b.p?.job_no ?? ''));
  const now = sites.flatMap((s) => (s.now ? [s.now] : [])), spent = now.reduce((a, d) => a + d.spent, 0), measured = now.reduce((a, d) => a + d.measured, 0), earned = now.reduce((a, d) => a + d.earned, 0), diff = earned - measured, blank = sites.filter((s) => s.now && !s.now.measured_crews), reasons = topReasons(lost), v = verdict(measured ? earned : null, measured);
  const url = (p: string) => `/app/site/result?p=${p}&d=${day}`;
  return (
    <div><Head />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Hours won or lost')} value={measured ? signed(diff) : '—'} icon={Scale} tone={measured && v !== 'level' ? (v === 'won' ? 'ok' : 'danger') : undefined} sub={measured ? tx('{a} hours should have been enough, {b} were spent', { a: fmtNum(earned, 0), b: fmtNum(measured, 0) }) : tx('nobody wrote a quantity')} />
          <Stat label={tx('Hours with a quantity')} value={spent ? tx('{n}%', { n: Math.round((measured / spent) * 100) }) : '—'} icon={Ruler} bar={spent ? { v: measured, max: spent } : undefined} sub={tx('of {n} man-hours on all sites', { n: fmtNum(spent, 0) })} />
          <Stat label={tx('Sites without a quantity')} value={blank.length} icon={CloudOff} tone={blank.length ? 'warn' : 'ok'} sub={blank.map((s) => s.p?.name).slice(0, 2).join(', ') || tx('every site wrote its figures')} />
          <Stat label={tx('Lost hours in 30 days')} value={fmtNum(reasons.reduce((a, r) => a + r.hours, 0), 0)} icon={Clock} sub={reasons[0] ? tx('most often: {r}', { r: REASON[reasons[0].reason as keyof typeof REASON] }) : tx('nothing was written down')} />
        </StatGrid>
        <Section title={tx('Sites')} sub={tx('The worst result first')} pad={false}>
          {sites.length ? <ul className="divide-y divide-border/60">{sites.map((s) => { const d = s.now, b = d?.measured_crews ? d.earned - d.measured : null, k = verdict(d?.measured_crews ? d.earned : null, d?.measured ?? 0), c = costs.get(s.id); return (
            <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-2.5 text-[13px] lg:grid-cols-[minmax(0,1fr)_110px_140px_130px_150px]">
              <Link href={url(s.id)} className="min-w-0 hover:text-gold"><span className="block truncate font-medium">{s.p?.name}</span><span className="block truncate text-[12px] text-muted">{s.p?.job_no}{d ? ` · ${tx('{n} people, {h} hours', { n: fmtNum(d.people, 0), h: fmtNum(d.spent, 0) })}` : ` · ${tx('no timesheet that day')}`}</span></Link>
              <span className="hidden text-[12px] text-muted lg:block">{d ? tx('{a} of {b} crews', { a: d.measured_crews, b: d.crews }) : ''}</span>
              <span className="hidden lg:block"><Days days={s.days} h={34} /></span>
              <span className="hidden text-end tabular-nums text-muted lg:block">{b !== null && c ? `${signed(b * c.cost)} ${c.currency}` : ''}</span>
              <span className="text-end"><Pill tone={TONE[k]}>{b === null ? tx('no quantity') : k === 'level' ? tx('as planned') : tx('{h} hours', { h: signed(b) })}</Pill></span>
            </li>); })}</ul> : <Empty title={tx('No timesheets in these two weeks')} />}
        </Section>
        {reasons.length > 0 && <Reasons list={reasons} />}
      </div>
    </div>);
}

const Reasons = ({ list }: { list: ReturnType<typeof topReasons> }) => (
  <Section title={tx('Why hours were lost')} sub={tx('Last 30 days, as the sites wrote it')}>
    <ul className="space-y-2">{list.map((r) => <li key={r.reason} className="grid grid-cols-[110px_minmax(0,1fr)_120px] items-center gap-3 text-[13px]"><span>{REASON[r.reason as keyof typeof REASON]}</span><Bar value={r.hours} max={list[0].hours || 1} h={8} /><span className="text-end tabular-nums text-muted">{tx('{h} hours · {n}×', { h: fmtNum(r.hours, 0), n: r.times })}</span></li>)}</ul>
  </Section>);

async function Site({ supabase, project, day, today, Head }: { supabase: Client; project: { id: string; name: string }; day: string; today: string; Head: HeadType }) {
  const [all, jobs, lost, costs, vendors, rights, report] = await Promise.all([loadResults(supabase, addDays(day, -13), day, project.id), loadJobs(supabase, project.id), loadLost(supabase, addDays(day, -29), day, project.id), loadHourCosts(supabase), loadVendors(supabase), loadRights(supabase, 'saha'),
    supabase.from('daily_reports').select('id, status, daily_report_lines(crew, job_id, qty, reason, description)').eq('project_id', project.id).eq('report_date', day).maybeSingle().then((r) => r.data as { id: string; status: string; daily_report_lines: { crew: string | null; job_id: string | null; qty: number | null; reason: string | null; description: string }[] } | null)]);
  const rows = all.filter((r) => r.work_date === day).sort((a, b) => (balance(a) ?? 1e9) - (balance(b) ?? 1e9) || a.crew.localeCompare(b.crew, 'tr')), s = sumDay(rows), v = verdict(s.seen ? s.earned : null, s.measured), c = costs.get(project.id), reasons = topReasons(lost), active = jobs.filter((j) => j.is_active);
  const lines = report?.daily_report_lines ?? [], locked = report?.status === 'approved', write = rights.has('saha.daily_reports.create') && !locked, qty = (crew: string, job: string) => { const l = lines.filter((x) => x.crew === crew && x.job_id === job); return l.length ? l.reduce((a, x) => a + Number(x.qty ?? 0), 0) : null; };
  // The jobs a crew usually does, and whatever it did on that day.
  const jobsOf = (crew: string) => active.filter((j) => j.crew === crew || lines.some((l) => l.crew === crew && l.job_id === j.id)), others = (crew: string) => active.filter((j) => !jobsOf(crew).includes(j));
  return (
    <div><Head>{rights.has('saha.jobs.change') && <Link href={`/app/site/result/setup?p=${project.id}`} className="btn-ghost">{tx('Norms and crews')}</Link>}</Head>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Hours won or lost')} value={s.seen ? signed(s.balance) : '—'} icon={Scale} tone={s.seen && v !== 'level' ? (v === 'won' ? 'ok' : 'danger') : undefined} sub={s.seen ? [tx('{a} hours should have been enough, {b} were spent', { a: fmtNum(s.earned, 0), b: fmtNum(s.measured, 0) }), c && `${signed(s.balance * c.cost)} ${c.currency}`].filter(Boolean).join(' · ') : tx('nobody wrote a quantity')} />
          <Stat label={tx('Hours with a quantity')} value={s.spent ? tx('{n}%', { n: Math.round(s.share * 100) }) : '—'} icon={Ruler} bar={s.spent ? { v: s.measured, max: s.spent } : undefined} sub={tx('{a} of {b} crews', { a: s.seen, b: s.crews })} />
          <Stat label={tx('Hours on extra work')} value={fmtNum(s.extra, 0)} icon={Clock} href={`/app/site/extra?p=${project.id}`} sub={tx('written on tickets, not counted here')} />
          <Stat label={tx('Lost hours in 30 days')} value={fmtNum(reasons.reduce((a, r) => a + r.hours, 0), 0)} icon={CloudOff} sub={reasons[0] ? tx('most often: {r}', { r: REASON[reasons[0].reason as keyof typeof REASON] }) : tx('nothing was written down')} />
        </StatGrid>
        {!active.length ? <Empty title={tx('This site has no norms yet')} text={tx('Write how many hours one unit of each job should take. Then one quantity a day is enough to see the result.')} action={rights.has('saha.jobs.change') ? <Link href={`/app/site/result/setup?p=${project.id}`} className="btn-gold">{tx('Write the norms')}</Link> : undefined} />
          : !rows.length ? <Empty title={tx('No timesheet that day')} text={tx('The result needs the timesheets of the crews.')} action={<Link href={`/app/site/puantaj?yeni=1&p=${project.id}`} className="btn-ghost">{tx('Open the timesheets')}</Link>} /> : (
          <form action={saveDay} key={`${project.id}${day}`}><input type="hidden" name="project_id" value={project.id} /><input type="hidden" name="day" value={day} />
            <Section title={tx('Crews')} sub={locked ? tx('The daily report of this day is approved: the quantities stay as they are.') : write ? tx('Write what each crew finished; it goes into the daily report.') : undefined} pad={false}
              action={write ? <button className="btn-gold">{tx('Save the day')}</button> : report ? <Link href={`/app/site/daily/${report.id}`} className="text-[13px] text-gold hover:underline">{tx('Open the daily report')}</Link> : undefined}>
              <ul className="divide-y divide-border/60">{rows.map((r, i) => { const b = balance(r), k = verdict(r.earned, r.spent - r.extra), own = jobsOf(r.crew), rest = others(r.crew), delay = lines.find((l) => l.crew === r.crew && l.reason), trend = lastDays(day, 14).map((x) => { const d = all.find((y) => y.crew === r.crew && y.work_date === x); return { day: x, earned: d?.earned ?? null, spent: d ? d.spent - d.extra : 0 }; }); return (
                <li key={r.crew} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 text-[13px] xl:grid-cols-[minmax(0,210px)_minmax(0,1fr)_minmax(0,250px)_130px_150px]"><input type="hidden" name={`crew:${i}`} value={r.crew} />
                  <span className="min-w-0"><span className="block truncate font-medium">{r.crew}</span><span className="block truncate text-[12px] text-muted">{[tx('{n} people, {h} hours', { n: fmtNum(r.people, 0), h: fmtNum(r.spent, 0) }), r.extra > 0 && tx('{h} on extra work', { h: fmtNum(r.extra, 0) }), r.vendor_id && vendors.name(r.vendor_id)].filter(Boolean).join(' · ')}</span></span>
                  <span className="text-end xl:order-last"><Pill tone={TONE[k]}>{b === null ? tx('no quantity') : k === 'level' ? tx('as planned') : tx('{h} hours', { h: signed(b) })}</Pill>{b !== null && c && <span className="mt-0.5 block text-[12px] tabular-nums text-muted">{signed(b * c.cost)} {c.currency}</span>}</span>
                  <span className="col-span-2 flex flex-wrap items-center gap-2 xl:col-span-1">{own.map((j) => write ? <label key={j.id} className="inline-flex items-center gap-1.5"><span className="text-[12px] text-muted">{j.name}</span><input name={`q:${i}:${j.id}`} inputMode="decimal" defaultValue={numberInput(qty(r.crew, j.id))} className="input !w-24 text-end" /><span className="text-[12px] text-muted">{j.unit}</span></label> : qty(r.crew, j.id) !== null && <span key={j.id}>{j.name}: <b className="font-medium tabular-nums">{fmtNum(qty(r.crew, j.id), 1)} {j.unit}</b></span>)}
                    {write && rest.length > 0 && <details className="text-[12px]"><summary className="cursor-pointer text-muted hover:text-ink">{own.length ? tx('Another job') : tx('Which job did it do?')}</summary><span className="mt-1.5 flex gap-1.5"><select name={`job:${i}`} defaultValue="" aria-label={tx('Job')} className="input !w-44"><option value="">—</option>{rest.map((j) => <option key={j.id} value={j.id}>{j.name} ({j.unit})</option>)}</select><input name={`qty:${i}`} inputMode="decimal" aria-label={tx('Quantity')} className="input !w-24 text-end" /></span></details>}
                    {!write && !own.some((j) => qty(r.crew, j.id) !== null) && <span className="text-[12px] text-muted">{tx('no quantity')}</span>}</span>
                  <span className="col-span-2 flex items-center gap-2 xl:col-span-1">{write ? <><select name={`reason:${i}`} defaultValue={delay?.reason ?? ''} aria-label={tx('Why hours were lost')} className="input min-w-0 flex-1"><option value="">{tx('nothing was lost')}</option>{REASONS.map((x) => <option key={x} value={x}>{REASON[x]}</option>)}</select><input name={`lost:${i}`} inputMode="decimal" defaultValue={numberInput(delay?.qty ?? null)} aria-label={tx('Hours lost')} placeholder={tx('hours')} className="input !w-20 text-end" /></>
                    : delay ? <span className="text-[12px] text-danger">{REASON[delay.reason as keyof typeof REASON]}{delay.qty ? ` · ${tx('{h} hours lost', { h: fmtNum(delay.qty, 0) })}` : ''}</span> : null}</span>
                  <span className="hidden xl:block"><Days days={trend} h={34} /></span>
                </li>); })}</ul>
            </Section>
          </form>)}
        {reasons.length > 0 && <Reasons list={reasons} />}
        {day >= today && <p className="text-[12px] text-muted">{tx('The day is not over: the figures can still change.')}</p>}
      </div>
    </div>);
}
