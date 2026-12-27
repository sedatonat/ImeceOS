import Link from 'next/link';
import { Archive, Banknote, BadgeCheck, CalendarClock, CircleSlash, FileText, HardHat, PackageOpen, ShieldCheck, ShoppingCart, Users } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Bar, Empty, Field, Pill, Section, SidePanel, Stat, StatGrid } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { fmtDay } from '@/lib/format';
import { sums } from '@/lib/money-sums';
import { loadClosing, loadSteps } from '@/lib/oversight-server';
import { OPEN_ROW, STEP, USUAL, openHref, phaseOf, stepTitle, type Closing, type Phase, type Step } from '@/lib/project-closing';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { Left, PeopleSelect } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { closeProject, moveStep, reopenProject, saveStep, startClosing } from './actions';

type SP = { p?: string; s?: string };
const HOME = '/app/projects/closing', DUE = new Set(['pay', 'bill', 'cheque', 'paper', 'action', 'handover']);
const ICON: Record<string, any> = { mr: ShoppingCart, po: ShoppingCart, ship: PackageOpen, pay: Banknote, bill: Banknote, bond_out: ShieldCheck, bond_in: ShieldCheck, cheque: Banknote, change: Banknote, claim: Banknote, ncr: BadgeCheck, punch: BadgeCheck, handover: BadgeCheck, defect: BadgeCheck, permit: HardHat, stock: PackageOpen, machine: HardHat, rental: HardHat, people: Users, bed: Users, device: Users, paper: FileText, action: FileText, lesson: FileText };

/** Closing a project: what the records still hold open, the steps no record knows, and the last word. */
export default async function ClosingPage(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive(), today = todayIst();
  const [rights, all, steps, people, one] = await Promise.all([loadRights(supabase, 'anaveri'), loadClosing(supabase), loadSteps(supabase), loadPeople(supabase), sp.p ? loadClosing(supabase, sp.p) : Promise.resolve([])]), manage = rights.has('anaveri.projects.change');
  const of = (p: Phase) => all.filter((x) => phaseOf(x) === p), closing = of('closing'), loose = of('loose'), near = of('near'), running = of('running'), closed = of('closed').sort((a, b) => b.closed_on!.localeCompare(a.closed_on!));
  const mine = (id: string) => steps.filter((s) => s.project_id === id), late = (s: Step) => s.status === 'open' && !!s.due_on && s.due_on < today, todo = (id: string) => mine(id).filter((s) => s.status === 'open').sort((a, b) => (a.due_on ?? '9').localeCompare(b.due_on ?? '9') || a.sort - b.sort), next = (id: string) => todo(id)[0];
  const openSteps = closing.flatMap((p) => mine(p.id).filter((s) => s.status === 'open')), lateSteps = openSteps.filter(late), total = (l: Closing[]) => l.reduce((a, p) => a + p.n, 0), sel = one[0] ?? null, url = (o: Partial<SP> = {}) => { const q = new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][]).toString(); return `${HOME}${q ? `?${q}` : ''}`; };
  const open = (p: Closing) => (p.n ? tx('{n} open items in {k} places', { n: p.n, k: p.kinds }) : tx('the records hold nothing open')), first = closing.map((p) => p.since!).sort()[0];
  return (
    <div>
      <PageTitle title={tx('Closing a project')} sub={tx('The work is over, but guarantees, stock, people and unpaid certificates stay behind. Here they are counted from the records, project by project.')}><Link href="/app/projects" className="btn-ghost">{tx('All projects')}</Link></PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Being closed')} value={closing.length} icon={Archive} sub={first ? tx('the longest since {d}', { d: fmtDay(first) }) : tx('no closing has begun')} />
          <Stat label={tx('Open in the records')} value={total(closing)} icon={PackageOpen} tone={total(closing) ? 'warn' : 'ok'} sub={tx('in the projects being closed')} />
          <Stat label={tx('Steps late')} value={lateSteps.length} icon={CalendarClock} tone={lateSteps.length ? 'danger' : 'ok'} sub={tx('of {n} open steps', { n: openSteps.length })} />
          <Stat label={tx('Switched off, not closed')} value={loose.length} icon={CircleSlash} tone={loose.length ? 'warn' : undefined} sub={loose.length ? tx('with {n} open items', { n: total(loose) }) : tx('no such project')} />
        </StatGrid>

        <Section title={tx('Being closed')} n={closing.length} pad={false}>{!closing.length ? <Empty title={tx('No closing has begun')} text={tx('Begin with a project whose work is over; the usual steps are laid out for you.')} /> : <ul className="divide-y divide-border/60">{closing.map((p) => { const n = next(p.id), done = p.steps - p.steps_open; return (
          <Row key={p.id} p={p} sub={[tx('since {d}', { d: fmtDay(p.since) }), open(p)].join(' · ')}
            mid={<span title={tx('{a} of {b} steps', { a: done, b: p.steps })}><Bar value={p.steps ? (done / p.steps) * 100 : 0} tone="ok" h={8} /><span className="mt-1 block text-[12px] text-muted">{tx('{a} of {b} steps', { a: done, b: p.steps })}</span></span>}
            end={n ? <><span className="block truncate text-[12px] text-muted">{stepTitle(n)}</span>{late(n) ? <Pill tone="danger">{tx('{n} days late', { n: dayDiff(n.due_on!, today) })}</Pill> : n.due_on ? <Left days={dayDiff(today, n.due_on)} /> : null}</> : <Pill tone={p.n ? 'warn' : 'ok'}>{p.n ? tx('steps done, records open') : tx('ready to close')}</Pill>} />); })}</ul>}</Section>

        {loose.length > 0 && <Section title={tx('Switched off, not closed')} n={loose.length} sub={tx('Nobody books on them any more, but nobody has looked at what stayed behind either')} pad={false}><ul className="divide-y divide-border/60">{loose.map((p) => <Row key={p.id} p={p} sub={open(p)} mid={null} end={begin(p)} />)}</ul></Section>}

        {near.length > 0 && <Section title={tx('The end is near')} n={near.length} sub={tx('The contract ends within four months, or the work is almost done')} pad={false}><ul className="divide-y divide-border/60">{near.map((p) => <Row key={p.id} p={p} sub={[p.end ? tx('contract until {d}', { d: fmtDay(p.end) }) : null, p.done !== null ? tx('{n}% done', { n: Math.round(p.done) }) : null, open(p)].filter(Boolean).join(' · ')} mid={null} end={begin(p)} />)}</ul></Section>}

        {running.length > 0 && <details className="card"><summary className="cursor-pointer px-4 py-3 text-[13px] font-medium">{tx('{n} projects are still running', { n: running.length })}</summary><ul className="divide-y divide-border/60 border-t border-border/60">{running.map((p) => <Row key={p.id} p={p} sub={[p.end ? tx('contract until {d}', { d: fmtDay(p.end) }) : tx('no contract entered'), p.done !== null ? tx('{n}% done', { n: Math.round(p.done) }) : null].filter(Boolean).join(' · ')} mid={null} end={null} />)}</ul></details>}

        {closed.length > 0 && <Section title={tx('Closed')} n={closed.length} pad={false}><ul className="divide-y divide-border/60">{closed.map((p) => <Row key={p.id} p={p} sub={[tx('closed on {d}', { d: fmtDay(p.closed_on) }), people.name(p.closed_by), p.note].filter(Boolean).join(' · ')} mid={null} end={p.n ? <Pill tone="warn">{tx('{n} still open', { n: p.n })}</Pill> : <Pill tone="ok">{tx('nothing is open')}</Pill>} />)}</ul></Section>}
      </div>

      {sel && <SidePanel wide title={sel.name} sub={[sel.job_no, sel.end ? tx('contract until {d}', { d: fmtDay(sel.end) }) : null, sel.done !== null ? tx('{n}% done', { n: Math.round(sel.done) }) : null].filter(Boolean).join(' · ')} close={url()} actions={<Link href={`/app/projects/${sel.id}`} className="btn-ghost">{tx('Open the project')}</Link>}>{panel(sel)}</SidePanel>}
    </div>
  );

  function Row({ p, sub, mid, end }: { p: Closing; sub: string; mid: React.ReactNode; end: React.ReactNode }) {
    return <li><Link href={url({ p: p.id })} scroll={false} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px] hover:bg-surface-2/50 sm:grid-cols-[minmax(0,1fr)_160px_190px] ${sel?.id === p.id ? 'bg-gold/10' : ''}`}>
      <span className="min-w-0"><b className="block truncate font-medium">{p.name}</b><span className="block text-[12px] text-muted sm:truncate"><span className="font-mono">{p.job_no}</span> · {sub}</span></span><span className="hidden sm:block">{mid}</span><span className="min-w-0 max-w-[190px] text-end">{end}</span></Link></li>;
  }
  function begin(p: Closing) { return <Pill tone={p.active ? 'muted' : 'warn'}>{manage ? tx('begin closing') : tx('not begun')}</Pill>; }

  function panel(p: Closing) {
    const phase = phaseOf(p), list = mine(p.id), over = list.filter((s) => s.status !== 'open'), rows = p.rows ?? [], left = p.n + p.steps_open;
    return <div className="space-y-5">
      {p.closed_on && <div className="rounded-lg border border-border bg-surface-2/50 px-3 py-2 text-[13px]"><Pill tone="ok">{tx('closed on {d}', { d: fmtDay(p.closed_on) })}</Pill> <span className="text-muted">{people.name(p.closed_by)}</span>{p.note && <p className="mt-1">{p.note}</p>}</div>}
      {phase === 'closing' && <Section title={tx('Steps')} n={list.length} sub={tx('What no record knows: signatures, clearances, subscriptions')} pad={false}><ul className="divide-y divide-border/60">{todo(p.id).map((s) => step(s, p))}</ul>
        {over.length > 0 && <details className="border-t border-border/60" open={over.some((s) => s.id === sp.s) || over.length === list.length}><summary className="cursor-pointer px-4 py-2.5 text-[13px] font-medium">{tx('{n} steps are behind us', { n: over.length })}</summary><ul className="divide-y divide-border/60 border-t border-border/60">{over.map((s) => step(s, p))}</ul></details>}
        {manage && <details className="border-t border-border/60"><summary className="cursor-pointer px-4 py-2.5 text-[13px] font-medium">{tx('Add a step of our own')}</summary><form action={saveStep} data-reset className="grid grid-cols-1 gap-3 border-t border-border/60 p-4 sm:grid-cols-2"><input type="hidden" name="project" value={p.id} /><input type="hidden" name="back" value={url({ p: p.id })} />
          <Field label={tx('What has to be done?')} required wide><input name="title" required maxLength={200} className="input" /></Field><Field label={tx('Who does it?')}><PeopleSelect name="owner" list={people.list} /></Field><Field label={tx('Until when?')}><DateField name="due" /></Field><div className="sm:col-span-2 sm:text-end"><button className="btn-ghost">{tx('Add')}</button></div></form></details>}</Section>}

      <Section title={tx('Open in the records')} n={rows.length} sub={rows.length ? tx('Each line leads to the list where it is finished') : undefined} pad={false}>
        {!rows.length ? <Empty title={tx('The records hold nothing open')} compact /> : <ul className="divide-y divide-border/60">{rows.map((r) => { const Icon = ICON[r.key] ?? FileText, money = r.sums ? sums(Object.entries(r.sums).map(([cur, amount]) => ({ amount, cur }))) : null; return (
          <li key={r.key}><Link href={openHref(r.key, p)} className="flex items-center gap-3 px-4 py-2 text-[13px] hover:bg-surface-2/50"><Icon size={16} className="shrink-0 text-muted" aria-hidden /><span className="min-w-0 flex-1"><span className="block">{OPEN_ROW[r.key]}</span>{(r.since || money) && <span className="block text-[12px] text-muted">{[money, r.since ? sinceText(r.key, r.since) : null].filter(Boolean).join(' · ')}</span>}</span><span className="text-base font-semibold tabular-nums">{r.key === 'lesson' ? '' : r.n}</span></Link></li>); })}</ul>}
      </Section>

      {manage && phase === 'closing' && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-2/40 px-4 py-3"><p className="min-w-0 flex-1 basis-56 text-[13px]">{left ? tx('{n} things are still open. The project can be closed all the same, with a reason.', { n: left }) : tx('Nothing is open. The project can be closed.')}</p>
        <form action={closeProject}><input type="hidden" name="project" value={p.id} /><ConfirmButton className={left ? 'btn-ghost' : 'btn-gold'} title={tx('Close this project?')} message={tx('Nobody can open a request or an order on it any more. It can be opened again later.')} confirmLabel={tx('Close the project')} reason={{ name: 'note', label: left ? tx('Why is it closed with open items?') : tx('Note for later'), required: !!left }}>{tx('Close the project')}</ConfirmButton></form></div>}

      {manage && phase !== 'closing' && phase !== 'closed' && <Section title={tx('Begin the closing')} sub={tx('Take out what does not apply; owners and days can be changed later')}><form action={startClosing} className="space-y-3"><input type="hidden" name="project" value={p.id} />
        <ul className="divide-y divide-border/60 rounded-lg border border-border/60">{USUAL.map((u) => <li key={u.key} className="grid grid-cols-1 items-center gap-2 px-3 py-2 text-[13px] sm:grid-cols-[minmax(0,1fr)_170px_150px]"><label className="flex items-center gap-2"><input type="checkbox" name={`on_${u.key}`} defaultChecked />{STEP[u.key]}</label><PeopleSelect name={`owner_${u.key}`} list={people.list} value={lastOwner(u.key)} /><DateField name={`due_${u.key}`} defaultValue={addDays(p.end && p.end > today ? p.end : today, u.after)} /></li>)}</ul>
        <div className="flex flex-wrap items-end justify-between gap-3"><Field label={tx('Closing begins on')}><DateField name="on" defaultValue={today} /></Field><button className="btn-gold">{tx('Begin')}</button></div></form></Section>}

      {manage && !p.active && phase !== 'loose' && <form action={reopenProject}><input type="hidden" name="project" value={p.id} /><ConfirmButton className="btn-ghost" title={tx('Open this project again?')} message={tx('Requests and orders can be opened on it again. The steps stay as they are.')} confirmLabel={tx('Open it again')}>{tx('Open the project again')}</ConfirmButton></form>}
    </div>;
  }
  /** Money, papers and actions carry the day they are due; the rest the day they were opened. */
  function sinceText(key: string, d: string) { return !DUE.has(key) ? tx('the oldest from {d}', { d: fmtDay(d) }) : d < today ? tx('due since {d}', { d: fmtDay(d) }) : tx('the first due on {d}', { d: fmtDay(d) }); }
  function lastOwner(key: string) { return steps.filter((s) => s.key === key && s.owner_id).sort((a, b) => (b.due_on ?? '').localeCompare(a.due_on ?? ''))[0]?.owner_id ?? null; }

  function lateBy(s: Step) { return <Pill tone="danger">{tx('{n} days late', { n: dayDiff(s.due_on!, today) })}</Pill>; }
  function step(s: Step, p: Closing) {
    const may = manage || s.owner_id === user.id, back = url({ p: p.id }), wide = sp.s === s.id;
    return <li key={s.id} className="px-4 py-2.5 text-[13px]"><div className="flex items-center gap-3">
      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${s.status === 'done' ? 'border-ok bg-ok/15 text-ok' : 'border-border text-muted'}`}>{s.status === 'done' ? <BadgeCheck size={13} /> : s.status === 'skipped' ? <CircleSlash size={12} /> : null}</span>
      <Link href={url({ p: p.id, s: wide ? undefined : s.id })} scroll={false} className="min-w-0 flex-1"><span className={`block ${s.status === 'open' ? 'font-medium' : 'text-muted'}`}>{stepTitle(s)}</span><span className="block text-[12px] text-muted">{[s.owner_id ? people.name(s.owner_id) : tx('nobody yet'), s.status === 'done' ? tx('done on {d}', { d: fmtDay(s.done_on) }) : s.status === 'skipped' ? tx('not needed') : s.due_on ? fmtDay(s.due_on) : null, s.note].filter(Boolean).join(' · ')}</span>{late(s) && <span className="mt-1 block sm:hidden">{lateBy(s)}</span>}</Link>
      {late(s) && <span className="hidden sm:block">{lateBy(s)}</span>}
      {may && s.status === 'open' && <form action={moveStep}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="to" value="done" /><input type="hidden" name="back" value={back} /><button className="btn-ghost !px-3 !py-1.5 text-[12px]">{tx('Done')}</button></form>}</div>
      {wide && <div className="mt-3 space-y-4 rounded-lg border border-border/60 bg-surface-2/30 p-3">
        {may && s.status === 'open' && <form action={moveStep} className="grid grid-cols-1 gap-3 sm:grid-cols-[150px_minmax(0,1fr)_auto] sm:items-end"><input type="hidden" name="id" value={s.id} /><input type="hidden" name="to" value="done" /><input type="hidden" name="back" value={back} /><Field label={tx('Done on')}><DateField name="on" max={today} defaultValue={today} /></Field><Field label={tx('Note')}><input name="note" maxLength={1000} defaultValue={s.note ?? ''} className="input" /></Field><button className="btn-ghost">{tx('Mark as done')}</button></form>}
        {manage && s.status === 'open' && <form action={saveStep} className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_150px_auto] sm:items-end"><input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={url({ p: p.id, s: s.id })} /><Field label={tx('Who does it?')}><PeopleSelect name="owner" list={people.list} value={s.owner_id} /></Field><Field label={tx('Until when?')}><DateField name="due" defaultValue={s.due_on ?? ''} /></Field><button className="btn-ghost">{tx('Save')}</button></form>}
        <Files supabase={supabase} type="pc_step" id={s.id} back={url({ p: p.id, s: s.id })} can={may} />
        {may && <form action={moveStep} className="text-end"><input type="hidden" name="id" value={s.id} /><input type="hidden" name="to" value={s.status === 'open' ? 'skipped' : 'open'} /><input type="hidden" name="back" value={back} />{s.status === 'open' ? <ConfirmButton className="text-[12px] text-muted hover:text-ink" title={tx('Is this step not needed here?')} message={stepTitle(s)} confirmLabel={tx('Not needed here')} reason={{ name: 'note', label: tx('Why is it not needed?'), required: true }}>{tx('Not needed here')}</ConfirmButton> : <button className="text-[12px] text-muted hover:text-ink">{tx('Open this step again')}</button>}</form>}
      </div>}
    </li>;
  }
}
