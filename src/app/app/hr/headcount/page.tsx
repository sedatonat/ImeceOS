import Link from 'next/link';
import { ArrowLeftRight, CalendarRange, UserPlus, Users } from 'lucide-react';
import { Empty, More, Pill, Section, SidePanel, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum } from '@/lib/format';
import { addMonths, monthOf } from '@/lib/camp';
import { loadProjects } from '@/lib/design-server';
import { monthLabel } from '@/lib/finance';
import { byTrade, gaps, months, nowOf, planOf, swaps, TRADES } from '@/lib/people-plan';
import { loadBoard, loadCountries, loadPlan, tradeNames } from '@/lib/people-plan-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { savePlan } from '../plan-actions';
import { numberInput } from '@/lib/number';

type SP = { p?: string; m?: string; edit?: string; all?: string };
/** A difference in words of colour: people are missing, people become free, or it fits. */
const Diff = ({ n, small = 2 }: { n: number; small?: number }) => <span className={`tabular-nums ${Math.abs(n) <= small ? 'text-muted' : n > 0 ? 'font-semibold text-danger' : 'text-ok'}`}>{n > 0 ? `+${fmtNum(n, 0)}` : fmtNum(n, 0)}</span>;

/** How many people of each trade a site needs in the coming months, against the timesheets of today. Before hiring it shows who becomes free elsewhere. */
export default async function Headcount(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), first = monthOf(today), back2 = addMonths(first, -2);
  const [projects, plan, board, rights, country] = await Promise.all([loadProjects(supabase), loadPlan(supabase, back2), loadBoard(supabase, back2), loadRights(supabase, 'hr'), loadCountries(supabase)]);
  const name = tradeNames(), cur = projects.of(sp.p), can = rights.has('hr.headcount.change'), ask = rights.has('hr.openings.create'), ahead = months(addMonths(first, 1), 6), month = ahead.includes(`${sp.m}-01`) ? `${sp.m}-01` : ahead[0];
  const sites = projects.list.filter((p) => p.is_active && (plan.some((x) => x.project_id === p.id) || board.last.some((x) => x.p === p.id))), scope = cur ? [cur.id] : sites.map((p) => p.id);
  const trades = [...new Set([...plan.map((x) => x.trade), ...board.last.map((x) => x.t)])].sort(byTrade), at = gaps(plan, board, month), all = swaps(at, country), moves = cur ? all.filter((s) => s.from === cur.id || s.to === cur.id) : all;
  const site = scope.reduce((a, p) => a + trades.reduce((b, t) => b + nowOf(board, p, t), 0), 0), planned = (p: string, m: string) => plan.filter((x) => x.project_id === p && x.month === m).reduce((a, x) => a + x.planned, 0);
  const mine = at.filter((g) => scope.includes(g.project)), short = mine.reduce((a, g) => a + Math.max(0, g.gap), 0), movable = moves.filter((s) => !s.abroad && (!cur || s.to === cur.id)).reduce((a, s) => a + s.n, 0), last = board.last.filter((x) => scope.includes(x.p)).map((x) => x.d).sort().at(-1);
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: cur?.id, m: sp.m, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/hr/headcount${x.size ? `?${x}` : ''}`; }, job = (id: string) => projects.of(id)?.name ?? '—';
  const hire = (p: string, t: string, n: number) => `/app/hr/recruitment?ask=1&p=${p}&t=${t}&n=${n}&on=${month}`, shown = sp.all ? moves : moves.slice(0, 6);
  const rest = mine.map((g) => ({ ...g, left: g.gap - all.filter((s) => s.to === g.project && s.trade === g.trade && !s.abroad).reduce((a, s) => a + s.n, 0) })).filter((g) => g.left >= 3).sort((a, b) => b.left - a.left);
  return (
    <div>
      <PageTitle title={tx('Headcount plan')} sub={tx('How many people of each trade are needed, and who becomes free elsewhere')}>
        <ProjectPick list={sites} cur={cur?.id} keep={{ m: sp.m }} />
        {cur && can && <Link href={url({ edit: '1' })} scroll={false} className="btn-gold">{tx('Change the plan')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('On site')} value={fmtNum(site, 0)} icon={Users} sub={last ? tx('timesheet of {d}', { d: fmtDay(last) }) : tx('no timesheet yet')} />
          <Stat label={tx('Planned for {m}', { m: monthLabel(month.slice(0, 7)) })} value={fmtNum(scope.reduce((a, p) => a + planned(p, month), 0), 0)} icon={CalendarRange} sub={tx('this month {n}', { n: fmtNum(scope.reduce((a, p) => a + planned(p, first), 0), 0) })} />
          <Stat label={tx('Missing by then')} value={fmtNum(short, 0)} icon={UserPlus} tone={short ? 'danger' : 'ok'} sub={short ? tx('counted trade by trade') : tx('every trade is covered')} />
          <Stat label={tx('Free on another site')} value={fmtNum(movable, 0)} icon={ArrowLeftRight} tone={movable ? 'gold' : undefined} sub={movable ? tx('move them before hiring') : tx('nobody in the same country')} href={moves.length ? '#move' : undefined} />
        </StatGrid>
        <nav aria-label={tx('Month')} className="flex flex-wrap gap-1.5">{ahead.map((m) => <Link key={m} href={url({ m: m.slice(0, 7) })} scroll={false} aria-current={m === month ? 'page' : undefined} className={`rounded-lg border px-3 py-1.5 text-[13px] ${m === month ? 'border-gold bg-gold/10 font-semibold' : 'border-border text-muted hover:text-ink'}`}>{monthLabel(m.slice(0, 7))}</Link>)}</nav>

        {moves.length > 0 && <div id="move" className="scroll-mt-4"><Section title={tx('Move people before hiring')} sub={tx('One site needs fewer, another needs more of the same trade in {m}', { m: monthLabel(month.slice(0, 7)) })} pad={false} action={moves.length > 6 ? <More href={url({ all: sp.all ? undefined : '1' })}>{sp.all ? tx('Show less') : tx('All {n}', { n: moves.length })}</More> : undefined}>
          <ul className="divide-y divide-border/60">{shown.map((s) => <li key={`${s.trade}${s.from}${s.to}`} className="grid grid-cols-1 items-center gap-x-5 gap-y-0.5 px-4 py-2.5 text-[13px] lg:grid-cols-[220px_minmax(0,1fr)_200px]"><span className="text-[14px] font-medium">{tx('{n} people', { n: s.n })} · {name(s.trade)}</span><span className="min-w-0 text-muted">{job(s.from)} <span aria-hidden>→</span><span className="sr-only">{tx('to')}</span> <span className="text-ink">{job(s.to)}</span></span><span className="lg:text-end">{s.abroad ? <Pill tone="warn">{tx('work permit needed')}</Pill> : <Pill tone="ok">{tx('same country')}</Pill>}</span></li>)}</ul></Section></div>}

        {rest.length > 0 && <Section title={tx('Still to be hired')} sub={tx('What is missing after everybody in the same country has been moved')} pad={false}>
          <ul className="divide-y divide-border/60">{rest.slice(0, cur ? 20 : 8).map((g) => <li key={`${g.project}${g.trade}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 px-4 py-2.5 text-[13px] lg:grid-cols-[220px_minmax(0,1fr)_200px]"><span className="text-[14px] font-medium">{tx('{n} people', { n: g.left })} · {name(g.trade)}</span><span className="col-start-1 min-w-0 text-muted lg:col-start-auto">{!cur && <>{job(g.project)} · </>}{tx('{a} on site, {b} planned', { a: g.now, b: g.plan })}</span><span className="row-span-2 row-start-1 col-start-2 text-end lg:row-auto lg:col-start-auto">{ask && <Link href={hire(g.project, g.trade, g.left)} className="btn-ghost">{tx('Ask for people')}</Link>}</span></li>)}</ul></Section>}

        {cur ? (trades.some((t) => planOf(plan, cur.id, t, month) !== null || nowOf(board, cur.id, t)) ? <Section title={tx('By trade')} sub={tx('The small number is the difference to the people on site now')} pad={false}>
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Trade')}</th><th className="hidden !text-end md:table-cell">{monthLabel(addMonths(first, -1).slice(0, 7))}</th><th className="!text-end">{tx('Now')}</th>{[first, ...ahead].map((m) => <th key={m} className={`!text-end ${m === month ? 'text-ink' : m === first ? '' : 'hidden md:table-cell'}`}>{monthLabel(m.slice(0, 7))}</th>)}</tr></thead>
            <tbody>{trades.map((t) => { const now = nowOf(board, cur.id, t), was = board.months.find((x) => x.p === cur.id && x.t === t && x.m === addMonths(first, -1))?.n, wish = planOf(plan, cur.id, t, addMonths(first, -1)); return (
              <tr key={t}><td className="font-medium">{name(t)}</td><td className="hidden text-end tabular-nums md:table-cell">{was ?? '—'}{wish !== null && <span className="block text-[11px] text-muted">{tx('planned {n}', { n: wish })}</span>}</td><td className="text-end font-semibold tabular-nums">{now}</td>
                {[first, ...ahead].map((m) => { const n = planOf(plan, cur.id, t, m); return <td key={m} className={`text-end tabular-nums ${m === month ? 'bg-gold/5' : m === first ? '' : 'hidden md:table-cell'}`}>{n ?? '—'}{n !== null && <span className="block text-[11px]"><Diff n={n - now} /></span>}</td>; })}</tr>); })}</tbody></table></div></Section>
          : <div className="card"><Empty title={tx('This site has no headcount plan')} text={tx('Enter it for the coming months, or paste it from Excel.')} action={can && <Link href={url({ edit: '1' })} className="btn-gold">{tx('Enter the plan')}</Link>} /></div>) : <>
          <Section title={tx('By project')} sub={tx('Planned people per month; the small number is the difference to today')} pad={false}>
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Project')}</th><th className="!text-end">{tx('Now')}</th>{ahead.map((m) => <th key={m} className={`!text-end ${m === month ? 'text-ink' : 'hidden md:table-cell'}`}>{monthLabel(m.slice(0, 7))}</th>)}</tr></thead>
              <tbody>{sites.map((p) => { const now = trades.reduce((a, t) => a + nowOf(board, p.id, t), 0); return <tr key={p.id}><td><Link href={url({ p: p.id })} className="font-medium hover:text-gold">{p.name}</Link><span className="block text-[12px] text-muted">{p.job_no}</span></td><td className="text-end font-semibold tabular-nums">{fmtNum(now, 0)}</td>{ahead.map((m) => { const n = planned(p.id, m); return <td key={m} className={`text-end tabular-nums ${m === month ? 'bg-gold/5' : 'hidden md:table-cell'}`}>{n ? <>{fmtNum(n, 0)}<span className="block text-[11px]"><Diff n={n - now} small={5} /></span></> : '—'}</td>; })}</tr>; })}</tbody></table></div></Section>
          <Section title={tx('By trade')} sub={tx('All sites together')} pad={false}>
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Trade')}</th><th className="!text-end">{tx('On site now')}</th><th className="!text-end">{tx('Planned')}</th><th className="!text-end">{tx('Missing')}</th><th className="!text-end">{tx('Becomes free')}</th></tr></thead>
              <tbody>{trades.map((t) => { const g = at.filter((x) => x.trade === t); return <tr key={t}><td className="font-medium">{name(t)}</td><td className="text-end tabular-nums">{fmtNum(sites.reduce((a, p) => a + nowOf(board, p.id, t), 0), 0)}</td><td className="text-end tabular-nums">{fmtNum(g.reduce((a, x) => a + x.plan, 0), 0)}</td><td className="text-end tabular-nums text-danger">{fmtNum(g.reduce((a, x) => a + Math.max(0, x.gap), 0), 0)}</td><td className="text-end tabular-nums text-ok">{fmtNum(g.reduce((a, x) => a + Math.max(0, -x.gap), 0), 0)}</td></tr>; })}</tbody></table></div></Section>
        </>}
      </div>

      {sp.edit && cur && can && <SidePanel wide title={tx('Headcount plan')} sub={cur.name} close={url({})}>
        <form action={savePlan}><input type="hidden" name="project_id" value={cur.id} />
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Trade')}</th><th className="!text-end">{tx('Now')}</th>{ahead.map((m) => <th key={m} className="!text-end">{monthLabel(m.slice(0, 7))}</th>)}</tr></thead>
            <tbody>{[...new Set([...trades, ...TRADES.filter((t) => ['mason', 'rigger'].includes(t))])].sort(byTrade).map((t) => <tr key={t}><td className="whitespace-nowrap font-medium">{name(t)}</td><td className="text-end tabular-nums text-muted">{nowOf(board, cur.id, t)}</td>{ahead.map((m) => <td key={m} className="!px-1"><input name={`n_${t}_${m}`} inputMode="numeric" defaultValue={numberInput(planOf(plan, cur.id, t, m))} aria-label={`${name(t)} · ${monthLabel(m.slice(0, 7))}`} className="input !w-[68px] !px-2 text-end tabular-nums" /></td>)}</tr>)}</tbody></table></div>
          <button className="btn-gold mt-4 w-full">{tx('Save')}</button></form>
        <details className="mt-5 border-t border-border/60 pt-4"><summary className="cursor-pointer text-[13px] text-gold">{tx('Paste from Excel')}</summary>
          <form action={savePlan} className="mt-3 space-y-2"><input type="hidden" name="project_id" value={cur.id} /><p className="text-[12px] text-muted">{tx('First column: the trade. Then one column per month, beginning with {m}. A title row such as 01.2027, 02.2027 may be on top.', { m: monthLabel(first.slice(0, 7)) })}</p><textarea name="paste" rows={6} required className="input font-mono text-[12px]" /><button className="btn-ghost w-full">{tx('Take over')}</button></form></details>
      </SidePanel>}
    </div>
  );
}
