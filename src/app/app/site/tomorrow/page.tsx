import Link from 'next/link';
import { CalendarClock, HardHat, OctagonX, Printer, Truck, Users } from 'lucide-react';
import DateField from '@/components/DateField';
import { Empty, Pill, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addDays } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { loadProjects } from '@/lib/design-server';
import { clashes, hhmm, startRows, told, type DayFacts } from '@/lib/day-plan';
import { loadDaySites, loadFacts, loadPlan, nextDay, planBefore } from '@/lib/day-plan-server';
import { istDay, todayIst } from '@/lib/day';
import { fmtDateTime, fmtDay, fmtNum, fmtTime } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { PERMIT_TYPE } from '@/lib/site-day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { ProjectPick } from '../../contracts/parts';
import PlanForm from './PlanForm';

type SP = { p?: string; d?: string };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Written in the afternoon: which crew does what tomorrow, with which machine. What does not fit together is said before the crews have left. */
export default async function TomorrowPage(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), projects = await loadProjects(supabase), project = projects.of(sp.p);
  const next = await nextDay(supabase, today), day = sp.d && DAY.test(sp.d) && sp.d <= addDays(today, 30) ? sp.d : next;
  const title = day === next ? tx('Tomorrow on site') : day < today ? tx('The plan of {d}', { d: fmtDay(day) }) : day === today ? tx('Today on site') : tx('The plan of {d}', { d: fmtDay(day) });
  const Head = ({ children }: { children?: React.ReactNode }) => <PageTitle title={title} sub={day < today ? tx('What was planned, and who came') : tx('Who does what, where, with which machine, and what does not fit together')}>
    <ProjectPick list={projects.live} cur={project?.id}><DateField name="d" defaultValue={day} aria-label={tx('Day')} className="input !w-36" /></ProjectPick>{children}</PageTitle>;
  if (!project) return <All {...{ supabase, projects, day, today, Head }} />;
  const [facts, plan, rights] = await Promise.all([loadFacts(supabase, project.id, day), loadPlan(supabase, project.id, day), loadRights(supabase, 'saha')]);
  const print = <Link href={`/app/site/tomorrow/print?p=${project.id}&d=${day}`} className="btn-ghost"><Printer size={14} aria-hidden /> {tx('Print')}</Link>;
  if (day < today) return <Past {...{ plan, facts, day, Head, print }} />;
  const before = plan ? null : await planBefore(supabase, project.id, day, addDays(day, -7)), start = plan?.rows ?? startRows(facts, before?.rows), all = clashes(start, facts, day, project.id), bad = all.filter((c) => c.bad).length;
  const people = start.reduce((a, r) => a + r.people, 0), known = facts.crews.reduce((a, c) => a + c.people, 0), busy = new Set(start.filter((r) => r.people > 0 && r.work.trim()).map((r) => r.crew)).size, comes = facts.pours.length + facts.loads.length + facts.trips.length + facts.checks.length;
  const who = plan ? (await loadPeople(supabase)).name(plan.updated_by ?? plan.created_by) : null;
  return (
    <div><Head>{plan && print}</Head>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('The plan')} value={plan?.sent_at ? tx('Shared') : plan ? tx('Written') : tx('Not written yet')} icon={CalendarClock} tone={plan?.sent_at ? 'ok' : 'warn'} sub={plan?.sent_at ? fmtDateTime(plan.sent_at) : plan ? `${who && who !== '—' ? `${who} · ` : ''}${fmtDateTime(plan.updated_at)}` : fmtDay(day)} />
          <Stat label={tx('People planned')} value={fmtNum(people, 0)} icon={Users} sub={facts.last ? tx('{n} came on {d}', { n: fmtNum(known, 0), d: fmtDay(facts.last) }) : tx('no timesheet in the last two weeks')} />
          <Stat label={tx('Crews with a work')} value={`${busy} / ${facts.crews.length || busy}`} icon={HardHat} tone={busy < facts.crews.length ? 'warn' : 'ok'} sub={facts.away ? tx('{n} people are on leave', { n: facts.away }) : tx('nobody is on leave')} />
          <Stat label={tx('Will not work as written')} value={bad} icon={OctagonX} tone={bad ? 'danger' : 'ok'} sub={all.length > bad ? tx('and {n} things to look at', { n: all.length - bad }) : comes ? tx('{n} things come to the site that day', { n: comes }) : tx('nothing else to look at')} />
        </StatGrid>
        <PlanForm key={`${project.id}-${day}-${plan?.updated_at ?? 'new'}`} project={project.id} day={day} head={`${project.name} · ${fmtDay(day)}`} facts={facts} start={start} note={plan?.note ?? before?.note ?? ''} suggested={!plan} sent={!!plan?.sent_at} write={rights.has('saha.day_plan.change')}>
          <Comes f={facts} />
        </PlanForm>
      </div>
    </div>);
}

type HeadType = (p: { children?: React.ReactNode }) => React.JSX.Element;

/** What reaches the site on the day, by the clock: from the registers, nothing is typed here. */
function Comes({ f }: { f: DayFacts }) {
  const rows = [
    ...f.pours.map((p) => ({ k: `p${p.id}`, at: hhmm(p.at), what: tx('Concrete {n}', { n: p.number }), more: [`${fmtNum(p.qty, 1)} m³ ${p.grade ?? ''}`.trim(), p.location ?? p.element].filter(Boolean).join(' · '), href: '/app/site/concrete' })),
    ...f.checks.map((c) => ({ k: `c${c.id}`, at: fmtTime(c.at), what: tx('Inspection {n}', { n: c.number }), more: [c.title, c.location].filter(Boolean).join(' · '), href: `/app/qaqc/inspections/${c.id}` })),
    ...f.loads.map((l) => ({ k: `l${l.id}`, at: '', what: tx('Prefabricated load {n}', { n: l.number }), more: l.plate ?? '', href: '/app/fabrication/loads' })),
    ...f.trips.map((t) => ({ k: `t${t.code}`, at: '', what: tx('Vehicle {n}', { n: t.plate ?? t.code }), more: t.code, href: '/app/logistics' })),
  ].sort((a, b) => (a.at || '99').localeCompare(b.at || '99'));
  return (
    <Section title={tx('Comes to the site that day')} n={rows.length} pad={false}>
      {rows.length ? <ul className="divide-y divide-border/60">{rows.map((r) => <li key={r.k} className="grid grid-cols-[44px_minmax(0,1fr)] gap-2 px-4 py-2 text-[13px]"><span className="tabular-nums text-muted">{r.at || '—'}</span><Link href={r.href} className="min-w-0 hover:text-gold"><span className="block truncate font-medium">{r.what}</span>{r.more && <span className="block truncate text-[12px] text-muted">{r.more}</span>}</Link></li>)}</ul>
        : <p className="px-4 py-3 text-[13px] text-muted">{tx('No concrete, load, vehicle or inspection is planned for this day.')}</p>}
      {f.permits.length > 0 && <div className="border-t border-border px-4 py-2.5 text-[12px]"><p className="mb-1 text-muted">{tx('Open work permits')}</p><ul className="space-y-0.5">{f.permits.map((p) => <li key={p.id} className="truncate">{PERMIT_TYPE[p.kind] ?? p.kind} · {p.number}{p.location ? ` · ${p.location}` : ''}</li>)}</ul></div>}
    </Section>);
}

function Past({ plan, facts, day, Head, print }: { plan: Awaited<ReturnType<typeof loadPlan>>; facts: DayFacts; day: string; Head: HeadType; print: React.ReactNode }) {
  const rows = told(plan?.rows ?? [], facts), some = rows.some((r) => r.came !== null), p = rows.reduce((a, r) => a + r.plan, 0), c = rows.reduce((a, r) => a + (r.came ?? 0), 0), off = rows.filter((r) => r.came !== null && Math.abs(r.came - r.plan) > Math.max(2, r.plan * 0.1)).length;
  return (
    <div><Head>{plan && print}</Head>
      <div className="space-y-4 p-4 sm:p-6">
        {!plan ? <Empty title={tx('No plan was written for this day')} text={tx('Write the plan of the next day in the afternoon; the day after, this page shows who came.')} /> : <>
          <StatGrid cols={3}>
            <Stat label={tx('People planned')} value={fmtNum(p, 0)} icon={Users} sub={plan.sent_at ? tx('shared on {d}', { d: fmtDateTime(plan.sent_at) }) : tx('never shared with the crews')} />
            <Stat label={tx('People who came')} value={some ? fmtNum(c, 0) : '—'} icon={HardHat} tone={some && c < p * 0.9 ? 'warn' : some ? 'ok' : undefined} sub={some ? (c === p ? tx('as planned') : c < p ? tx('{n} fewer than planned', { n: p - c }) : tx('{n} more than planned', { n: c - p })) : tx('no timesheet for this day')} />
            <Stat label={tx('Crews that differ')} value={some ? off : '—'} icon={OctagonX} tone={off ? 'warn' : 'ok'} sub={tx('by more than a tenth')} />
          </StatGrid>
          <Section title={tx('Crew by crew')} sub={fmtDay(day)} pad={false}><div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Crew')}</th><th className="text-end">{tx('Planned')}</th><th className="text-end">{tx('Came')}</th><th className="text-end">{tx('Difference')}</th><th className="hidden sm:table-cell">{tx('Planned work')}</th></tr></thead>
            <tbody>{rows.map((r) => { const d = r.came === null ? null : r.came - r.plan; return <tr key={r.crew}><td><span className="font-medium">{r.crew}</span>{r.firm && <span className="block text-[12px] text-muted">{r.firm}</span>}<span className="block text-[12px] text-muted sm:hidden">{r.work}</span></td><td className="text-end tabular-nums">{r.plan}</td><td className="text-end tabular-nums">{r.came ?? '—'}</td><td className="text-end">{d === null ? '—' : <Pill tone={d === 0 ? 'ok' : Math.abs(d) > Math.max(2, r.plan * 0.1) ? 'warn' : 'muted'}>{d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '0'}</Pill>}</td><td className="hidden max-w-[420px] truncate sm:table-cell">{r.work || '—'}</td></tr>; })}</tbody></table></div></Section>
        </>}
      </div>
    </div>);
}

async function All({ supabase, projects, day, today, Head }: { supabase: Awaited<ReturnType<typeof requireActive>>['supabase']; projects: Awaited<ReturnType<typeof loadProjects>>; day: string; today: string; Head: HeadType }) {
  const sites = await loadDaySites(supabase, day), past = day < today;
  // What does not fit is only known where a plan is written.
  const bad = new Map(past ? [] : await Promise.all(sites.filter((s) => s.plan_id).map(async (s) => { const [f, p] = await Promise.all([loadFacts(supabase, s.project_id, day), loadPlan(supabase, s.project_id, day)]); return [s.project_id, clashes(p?.rows ?? [], f, day, s.project_id).filter((c) => c.bad).length] as const; })));
  const rows = sites.map((s) => ({ ...s, p: projects.of(s.project_id), bad: bad.get(s.project_id) ?? 0 })).sort((a, b) => Number(!!a.plan_id) - Number(!!b.plan_id) || Number(!!a.sent_at) - Number(!!b.sent_at) || (a.p?.job_no ?? '').localeCompare(b.p?.job_no ?? ''));
  const none = rows.filter((r) => !r.plan_id), told = rows.filter((r) => r.sent_at), wrong = rows.reduce((a, r) => a + r.bad, 0), people = rows.reduce((a, r) => a + r.people, 0);
  return (
    <div><Head />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Sites with a plan')} value={`${rows.length - none.length} / ${rows.length}`} icon={CalendarClock} tone={none.length ? 'warn' : 'ok'} sub={fmtDay(day)} bar={rows.length ? { v: rows.length - none.length, max: rows.length } : undefined} />
          <Stat label={tx('Shared with the crews')} value={told.length} icon={Truck} tone={told.length < rows.length ? 'warn' : 'ok'} sub={rows.length - none.length > told.length ? tx('{n} written but not shared', { n: rows.length - none.length - told.length }) : tx('every written plan was shared')} />
          <Stat label={tx('Will not work as written')} value={past ? '—' : wrong} icon={OctagonX} tone={wrong ? 'danger' : 'ok'} sub={wrong ? tx('at {n} sites', { n: rows.filter((r) => r.bad).length }) : tx('machines, crews and permits fit')} />
          <Stat label={tx('People planned')} value={fmtNum(people, 0)} icon={Users} sub={tx('{n} came the last time', { n: fmtNum(rows.reduce((a, r) => a + r.known_people, 0), 0) })} />
        </StatGrid>
        <Section title={tx('Sites')} sub={tx('A site without a plan stands first')} pad={false}>
          {rows.length ? <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Site')}</th><th className="hidden sm:table-cell">{tx('The plan')}</th><th className="hidden text-end sm:table-cell">{tx('Crews')}</th><th className="hidden text-end sm:table-cell">{tx('People')}</th><th className="hidden text-end sm:table-cell">{tx('Came the last time')}</th><th className="text-end">{tx('Will not work')}</th></tr></thead>
            <tbody>{rows.map((r) => { const plan = r.sent_at ? <Pill tone="ok">{tx('Shared {t}', { t: `${fmtDay(istDay(r.sent_at))} ${fmtTime(r.sent_at)}` })}</Pill> : r.plan_id ? <Pill tone="gold">{tx('Written, not shared')}</Pill> : <Pill tone="warn">{tx('No plan yet')}</Pill>; return <tr key={r.project_id}>
              <td><Link href={`/app/site/tomorrow?p=${r.project_id}&d=${day}`} className="font-medium hover:text-gold">{r.p?.name ?? '—'}</Link><span className="block text-[12px] text-muted">{r.p?.job_no}<span className="sm:hidden">{r.plan_id ? ` · ${tx('{n} people', { n: r.people })}` : ''}</span></span><span className="mt-1 block sm:hidden">{plan}</span></td>
              <td className="hidden sm:table-cell">{plan}</td>
              <td className="hidden text-end tabular-nums sm:table-cell">{r.plan_id ? `${r.crews} / ${r.known_crews}` : r.known_crews}</td><td className="hidden text-end tabular-nums sm:table-cell">{r.plan_id ? fmtNum(r.people, 0) : '—'}</td><td className="hidden text-end tabular-nums sm:table-cell">{fmtNum(r.known_people, 0)}</td>
              <td className="text-end">{past || !r.plan_id ? '—' : r.bad ? <Pill tone="danger">{r.bad}</Pill> : <Pill tone="ok">0</Pill>}</td></tr>; })}</tbody></table></div>
            : <Empty title={tx('No site worked in the last days')} />}
        </Section>
      </div>
    </div>);
}
