import Link from 'next/link';
import { CalendarPlus, ClipboardCheck, FileText, Gavel, HardHat, Hourglass, Landmark, PenLine, Plus, Printer, Settings2, TimerReset, Users } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import CopyText from '@/components/CopyText';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Empty, Field, FilterChips, Pill, Props, Section, Select, SidePanel, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { BOARD_KIND, DECISION_STATUS, DUTY, byDay, invitation, isLate, majority, rhythm, signState, tooLate, voters, type Board, type Decision, type Meeting } from '@/lib/board';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { loadBoards, loadDecisions, loadMeetings } from '@/lib/oversight-server';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { Left, PeopleSelect, ProjectSelect } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { decideTopic, saveBoard, saveMeeting, saveTopic, signDecision, stepDecision } from './actions';
import { numberInput } from '@/lib/number';

type SP = { v?: string; b?: string; id?: string; m?: string; new?: string; set?: string; t?: string; link?: string; p?: string };
const VIEWS = ['waiting', 'open', 'sign', 'done'] as const, CURS = ['TRY', 'EUR', 'USD', 'GBP', 'RUB'];
const ICON: Record<Board['kind'], any> = { board: Landmark, committee: Users, safety: HardHat };
const moved = (n: number) => (n ? (n === 1 ? tx('put off once') : tx('put off {n} times', { n })) : null), ORDER: Board['kind'][] = ['board', 'committee', 'safety'];
const STONE: Record<Decision['status'], Tone> = { waiting: 'gold', decided: 'gold', done: 'ok', rejected: 'muted', withdrawn: 'muted' };

/** Board decisions: what waits for a board, what it decided, who signed, and what became of it. */
export default async function Decisions(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive(), today = todayIst();
  const rights = await loadRights(supabase, 'rapor'), manage = rights.has('rapor.decisions.change'), sees = manage || rights.has('rapor.decisions.view');
  const [boards, meetings, { list, signs }, people, projects] = await Promise.all([loadBoards(supabase), loadMeetings(supabase, addDays(today, -400)), loadDecisions(supabase), loadPeople(supabase), loadProjects(supabase)]);
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, b: sp.b, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/reports/decisions${q ? `?${q}` : ''}`; };
  const of = new Map(boards.map((b) => [b.id, b])), may = (id: string | undefined | null) => manage || !!of.get(id ?? '')?.members.some((m) => m.person_id === user.id && m.duty !== 'member'), seat = boards.filter((b) => b.members.some((m) => m.person_id === user.id)), ask = rights.has('rapor.decisions.create') || manage || seat.length > 0;
  const beat = new Map(boards.map((b) => [b.id, rhythm(b, meetings, today)])), next = (d: Decision) => beat.get(d.board_id)?.next ?? null, on = boards.filter((b) => b.is_active).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const mine = list.filter((d) => !sp.b || d.board_id === sp.b), waiting = mine.filter((d) => d.status === 'waiting').sort(byDay), open = mine.filter((d) => d.status === 'decided').sort(byDay), late = open.filter((d) => isLate(d, today));
  const signed = new Map(mine.map((d) => [d.id, signState(d, signs, of.get(d.board_id), today)])), sign = mine.filter((d) => signed.get(d.id)!.missing.length).sort((a, b) => (a.decided_on ?? '').localeCompare(b.decided_on ?? '')), urgent = waiting.filter((d) => tooLate(d, next(d), today));
  const done = mine.filter((d) => ['done', 'rejected', 'withdrawn'].includes(d.status)).sort((a, b) => (b.done_on ?? b.decided_on ?? b.asked_on).localeCompare(a.done_on ?? a.decided_on ?? a.asked_on));
  const view = VIEWS.find((v) => v === sp.v) ?? (waiting.length || !open.length ? 'waiting' : 'open'), rows = { waiting, open, sign, done }[view];
  const place = (id: string | null) => (id ? projects.of(id)?.name ?? null : null), money = (d: Decision) => (d.amount === null ? null : `${fmtNum(d.amount, 0)} ${d.currency ?? ''}`), bname = (id: string) => of.get(id)?.name ?? '—';
  const sel = list.find((d) => d.id === sp.id) ?? null, meet = meetings.find((m) => m.id === sp.m) ?? null, setup = sp.set ? of.get(sp.set) ?? null : null, plan = sp.m === 'new' ? of.get(sp.b ?? '') ?? null : null;
  const overdue = on.filter((b) => beat.get(b.id)!.late || beat.get(b.id)!.open), top = on.filter((b) => b.kind !== 'safety'), safety = on.filter((b) => b.kind === 'safety');
  return (
    <div>
      <PageTitle title={tx('Board decisions')} sub={tx('What waits for a board, what it decided, who has signed and whether it was done.')}>
        {manage && <Link href={url({ set: 'new' })} scroll={false} className="btn-ghost"><Settings2 size={16} />{tx('New board')}</Link>}
        {ask && on.length > 0 && <Link href={url({ new: '1' })} scroll={false} className="btn-gold"><Plus size={16} />{tx('Put a topic forward')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!sees && <p className="rounded-lg border border-border bg-surface-2/50 px-3 py-2 text-[13px] text-muted">{seat.length ? tx('You see the boards you sit on, the topics you put forward and the decisions you carry out.') : tx('You see the topics you put forward and the decisions you carry out.')}</p>}
        <StatGrid>
          <Stat label={tx('Waiting for a board')} value={waiting.length} icon={Gavel} tone={urgent.length ? 'warn' : undefined} href={url({ v: 'waiting' })} sub={urgent.length ? tx('{n} cannot wait for the next meeting', { n: urgent.length }) : tx('all of them can wait for the meeting')} />
          <Stat label={tx('To be carried out')} value={open.length} icon={ClipboardCheck} href={url({ v: 'open' })} sub={tx('{n} due within 14 days', { n: open.filter((d) => d.due_on && d.due_on >= today && d.due_on <= addDays(today, 14)).length })} />
          <Stat label={tx('Late decisions')} value={late.length} icon={Hourglass} tone={late.length ? 'danger' : 'ok'} href={url({ v: 'open' })} sub={late.length ? tx('the oldest is {n} days late', { n: Math.max(...late.map((d) => dayDiff(d.due_on!, today))) }) : tx('nothing is late')} />
          <Stat label={tx('Signature missing')} value={sign.length} icon={PenLine} tone={sign.some((d) => signed.get(d.id)!.old) ? 'warn' : undefined} href={url({ v: 'sign' })} sub={tx('{n} for more than two weeks', { n: sign.filter((d) => signed.get(d.id)!.old).length })} />
        </StatGrid>

        {!sp.b && on.length > 0 && <Section title={tx('Boards and meetings')} n={on.length} sub={overdue.length ? tx('{n} of them should have met already', { n: overdue.length }) : tx('Every board meets in its own rhythm')} pad={false}>
          <ul className="divide-y divide-border/60">{top.map(line)}</ul>
          {safety.length > 0 && <details open={top.length < 2} className="border-t border-border/60"><summary className="cursor-pointer px-4 py-2.5 text-[13px] font-medium">{tx('OHS committees of the sites')} ({safety.length}){safety.some((b) => overdue.includes(b)) && <span className="ms-2"><Pill tone="danger">{tx('{n} overdue', { n: safety.filter((b) => overdue.includes(b)).length })}</Pill></span>}</summary><ul className="divide-y divide-border/60 border-t border-border/60">{safety.map(line)}</ul></details>}
        </Section>}
        {sp.b && of.has(sp.b) && <div className="flex flex-wrap items-center gap-3"><FilterChips chips={[{ label: bname(sp.b), href: url({ b: undefined }) }]} /><ul className="card min-w-0 flex-1 basis-full">{line(of.get(sp.b)!)}</ul></div>}

        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k })} tabs={[{ k: 'waiting', l: tx('Waiting'), n: waiting.length }, { k: 'open', l: tx('To be carried out'), n: open.length, tone: late.length ? 'danger' : undefined }, { k: 'sign', l: tx('Signature missing'), n: sign.length }, { k: 'done', l: tx('Ended'), n: done.length }]} /></div>
          {!rows.length ? <Empty title={!boards.length ? tx('No board is set up yet') : tx('Nothing here')} text={!boards.length && manage ? tx('Start with the board of directors: its members, its short code and how often it meets.') : undefined} />
            : <ul className="divide-y divide-border/60">{rows.map((d) => { const Icon = ICON[of.get(d.board_id)?.kind ?? 'board'], g = signed.get(d.id)!, w = tooLate(d, next(d), today); return (
              <li key={d.id}><Link href={url({ id: d.id })} scroll={false} className={`grid grid-cols-1 items-center gap-x-4 gap-y-1.5 px-4 py-2.5 text-[13px] hover:bg-surface-2/50 lg:grid-cols-[minmax(0,1fr)_170px_210px] ${sel?.id === d.id ? 'bg-gold/10' : ''}`}>
                <span className="flex min-w-0 items-center gap-3"><Icon size={16} className="shrink-0 text-muted" /><span className="min-w-0"><b className="block font-medium lg:truncate">{d.title}</b>
                  <span className="block text-[12px] text-muted lg:truncate">{(view === 'waiting' ? [bname(d.board_id), place(d.project_id), people.name(d.asked_by), moved(d.moved)]
                    : view === 'sign' ? [d.number, tx('missing: {who}', { who: g.missing.map((s) => people.name(s.person_id)).join(', ') })] : [d.number, bname(d.board_id), view === 'open' ? people.name(d.owner_id) : d.done_note]).filter(Boolean).join(' · ')}</span></span></span>
                <span className="hidden text-end tabular-nums lg:block">{view === 'sign' ? tx('{a} of {b} signed', { a: g.have, b: g.all.length }) : money(d) ?? '—'}</span>
                <span className="ps-7 lg:ps-0 lg:text-end">{view === 'waiting' ? (d.needed_on ? <Pill tone={w === 'passed' ? 'danger' : w ? 'warn' : 'muted'}>{w === 'passed' ? tx('the day is gone: {d}', { d: fmtDay(d.needed_on) }) : tx('needed by {d}', { d: fmtDay(d.needed_on) })}</Pill> : <span className="text-[12px] text-muted">{tx('no fixed day')}</span>)
                  : view === 'open' ? <span className="inline-flex flex-wrap items-center gap-1.5 lg:justify-end">{d.registry === 'needed' && <Pill tone="warn">{tx('to be registered')}</Pill>}<Left days={d.due_on ? dayDiff(today, d.due_on) : null} /></span>
                  : view === 'sign' ? <Pill tone={g.old ? 'warn' : 'muted'}>{tx('decided on {d}', { d: fmtDay(d.decided_on) })}</Pill> : <Pill tone={STONE[d.status]}>{DECISION_STATUS[d.status]}</Pill>}</span>
              </Link></li>); })}</ul>}
        </div>
      </div>

      {sp.new && ask && <SidePanel wide title={tx('Put a topic forward')} sub={tx('The board decides faster when it reads why, how much and by when')} close={url({})}>{topic({ board_id: sp.b ?? (seat[0] ?? top[0] ?? on[0])?.id, title: sp.t, link: sp.link, project_id: sp.p })}</SidePanel>}
      {(sp.set === 'new' || setup) && manage && <SidePanel wide title={setup ? setup.name : tx('New board')} sub={tx('Who sits on it, how often it meets, and the code before its decision numbers')} close={url({ set: undefined })}>{boardForm(setup)}</SidePanel>}
      {(meet || (plan && may(plan.id))) && meetingPanel(meet, meet ? of.get(meet.board_id)! : plan!)}
      {sel && (sel.status === 'waiting' ? topicPanel(sel) : decisionPanel(sel))}
    </div>
  );

  function line(b: Board) {
    const r = beat.get(b.id)!, Icon = ICON[b.kind], n = list.filter((d) => d.board_id === b.id && d.status === 'waiting').length, o = list.filter((d) => d.board_id === b.id && d.status === 'decided').length;
    return <li key={b.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-2.5 text-[13px] lg:grid-cols-[minmax(0,1fr)_130px_170px_180px_190px]">
      <span className="flex min-w-0 items-center gap-3"><Icon size={16} className="shrink-0 text-muted" /><span className="min-w-0"><Link href={url({ b: b.id, v: undefined })} className="block truncate font-medium hover:underline">{b.name}</Link><span className="block truncate text-[12px] text-muted">{[place(b.project_id), tx('{n} members', { n: voters(b).length }), b.every_days ? tx('every {n} days', { n: b.every_days }) : null].filter(Boolean).join(' · ')}</span></span></span>
      <span className="hidden text-[12px] text-muted lg:block">{r.last ? <Link href={url({ m: r.last.id })} scroll={false} className="hover:underline">{tx('last: {d}', { d: fmtDay(r.last.on_day) })}</Link> : tx('has not met yet')}</span>
      <span className="text-end lg:text-start">{r.open ? <Pill tone="warn">{tx('held on {d}?', { d: fmtDay(r.open.on_day) })}</Pill> : r.next ? <Link href={url({ m: r.next.id })} scroll={false} className="font-medium hover:underline">{tx('next: {d}', { d: fmtDay(r.next.on_day) })}</Link> : r.late ? <Pill tone="danger">{tx('{n} days overdue', { n: r.late })}</Pill> : <span className="text-muted">{r.due ? tx('due by {d}', { d: fmtDay(r.due) }) : tx('no date')}</span>}</span>
      <span className="hidden text-[12px] text-muted lg:block">{tx('{a} waiting · {b} open', { a: n, b: o })}</span>
      <span className="col-span-2 flex flex-wrap justify-end gap-2 lg:col-span-1">{may(b.id) && r.open && <Link href={url({ m: r.open.id })} scroll={false} className="btn-ghost !px-3 !py-1.5 text-[12px]">{tx('Record it as held')}</Link>}
        {r.next && <Link href={`/app/reports/decisions/agenda?m=${r.next.id}`} className="btn-ghost !px-3 !py-1.5 text-[12px]"><FileText size={14} />{tx('Agenda')}</Link>}
        {may(b.id) && !r.next && !r.open && <Link href={url({ b: b.id, m: 'new' })} scroll={false} className="btn-ghost !px-3 !py-1.5 text-[12px]"><CalendarPlus size={14} />{tx('Plan a meeting')}</Link>}
        {manage && sp.b === b.id && <Link href={url({ set: b.id })} scroll={false} className="btn-ghost !px-3 !py-1.5 text-[12px]">{tx('Edit')}</Link>}</span></li>;
  }

  function topic(d: Partial<Decision>) {
    return <form action={saveTopic} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label={tx('What should the board decide?')} required wide><input name="title" required maxLength={200} defaultValue={d.title ?? ''} className="input" autoFocus={!d.id && !d.title} /></Field>
      {!d.id && <Field label={tx('Which board?')} required><Select name="board" required defaultValue={d.board_id ?? ''} className="input">{on.map((b) => <option key={b.id} value={b.id}>{[b.name, place(b.project_id)].filter(Boolean).join(' · ')}</option>)}</Select></Field>}
      <Field label={tx('Project')}><ProjectSelect list={projects.live} value={d.project_id ?? null} none={tx('The company')} /></Field>
      <Field label={tx('Why, and what happens if it says no?')} wide><textarea name="reason" rows={4} maxLength={4000} defaultValue={d.reason ?? ''} className="input" /></Field>
      <Field label={tx('Needed by')} hint={tx('After this day the choice is gone')}><DateField name="needed_on" defaultValue={d.needed_on ?? ''} /></Field>
      <Field label={tx('How much is it about?')}><span className="flex gap-2"><input name="amount" inputMode="decimal" defaultValue={numberInput(d.amount)} className="input text-end" /><Select name="currency" defaultValue={d.currency ?? 'TRY'} aria-label={tx('Currency')} className="input !w-24">{[...new Set([...CURS, d.currency ?? 'TRY'])].map((c) => <option key={c}>{c}</option>)}</Select></span></Field>
      <div className="sm:col-span-2 sm:text-end"><button className={d.id ? 'btn-ghost' : 'btn-gold'}>{d.id ? tx('Save') : tx('Put it forward')}</button></div>
      {d.id && <input type="hidden" name="id" value={d.id} />}{d.link && <input type="hidden" name="link" value={d.link} />}
    </form>;
  }

  function facts(d: Decision): [React.ReactNode, React.ReactNode][] {
    return [[tx('The board'), bname(d.board_id)], ...(d.project_id ? [[tx('Project'), place(d.project_id)] as [string, any]] : []), ...(d.reason ? [[tx('Why'), <span key="r" className="whitespace-pre-line">{d.reason}</span>] as [string, any]] : []), ...(d.amount !== null ? [[tx('Amount'), money(d)] as [string, any]] : []),
      [tx('Put forward by'), `${people.name(d.asked_by)} · ${fmtDay(d.asked_on)}`], ...(d.link ? [[tx('The record behind it'), <Link key="l" href={d.link} className="text-gold hover:underline">{tx('See')}</Link>] as [string, any]] : [])];
  }

  function topicPanel(d: Decision) {
    const b = of.get(d.board_id)!, can = may(d.board_id), nx = next(d), w = tooLate(d, nx, today), held = meetings.filter((m) => m.board_id === d.board_id && m.held && m.on_day >= addDays(today, -120)).sort((x, y) => y.on_day.localeCompare(x.on_day));
    return <SidePanel wide title={d.title} sub={tx('Waits for {b}', { b: b.name })} close={url({})}><div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">{d.needed_on && <Pill tone={w === 'passed' ? 'danger' : w ? 'warn' : 'muted'}>{tx('needed by {d}', { d: fmtDay(d.needed_on) })}</Pill>}<span className="text-muted">{nx ? tx('The board meets on {d}.', { d: fmtDay(nx.on_day) }) : tx('No meeting is planned.')}</span>{d.moved > 0 && <Pill tone="muted">{moved(d.moved)}</Pill>}</div>
      {w && <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[13px]">{w === 'passed' ? tx('The day has passed. Ask the person who put it forward whether the choice still exists.') : tx('The board meets too late for this. Bring the meeting forward, or collect written approval: a decision by circulation needs {n} of {all} members.', { n: majority(voters(b).length), all: voters(b).length })}</p>}
      <Props rows={facts(d)} />
      {can && <Section title={tx('What did the board say?')}><form action={decideTopic} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={url({ id: d.id })} />
        <Field label={tx('Outcome')} required><select name="result" required defaultValue="" className="input"><option value="" disabled>{tx('Choose')}</option><option value="decided">{tx('Accepted')}</option><option value="rejected">{tx('Not approved')}</option><option value="later">{tx('Put off to the next meeting')}</option></select></Field>
        <Field label={tx('Where?')} hint={!held.length ? tx('Record the meeting as held first') : undefined}><select name="meeting" defaultValue={held.find((m) => m.on_day >= d.asked_on)?.id ?? 'c'} className="input">{held.map((m) => <option key={m.id} value={m.id}>{tx('Meeting of {d}', { d: fmtDay(m.on_day) })}</option>)}<option value="c">{tx('By circulation, in writing')}</option></select></Field>
        <Field label={tx('Text of the decision')} hint={tx('As it stands in the decision book')} wide><textarea name="body" rows={4} maxLength={8000} className="input" /></Field>
        <Field label={tx('Who carries it out?')}><PeopleSelect name="owner" list={people.list} value={d.asked_by} /></Field><Field label={tx('Deadline')}><DateField name="due" min={today} /></Field>
        <details className="rounded-lg border border-border/60 px-3 py-2 sm:col-span-2"><summary className="cursor-pointer text-[13px] font-medium">{tx('More detail')}</summary><div className="mt-3 grid grid-cols-1 gap-3 pb-1 sm:grid-cols-2">
          <Field label={tx('Day, if decided by circulation')}><DateField name="on" max={today} /></Field><label className="flex items-center gap-2 self-end pb-2 text-[13px]"><input type="checkbox" name="registry" />{tx('Must go to the notary or the trade registry')}</label>
          <Field label={tx('Who voted against?')} wide><span className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1 text-[13px]">{voters(b).map((m) => <label key={m.person_id} className="flex items-center gap-2"><input type="checkbox" name="against" value={m.person_id} />{people.name(m.person_id)}</label>)}</span></Field></div></details>
        <div className="sm:col-span-2 sm:text-end"><button className="btn-gold">{tx('Save the outcome')}</button></div></form></Section>}
      {(can || d.asked_by === user.id) && <details className="card"><summary className="cursor-pointer px-4 py-3 text-[13px] font-medium">{tx('Correct the topic')}</summary><div className="space-y-4 border-t border-border/60 p-4">{topic(d)}
        <form action={stepDecision}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="step" value="withdraw" /><input type="hidden" name="back" value={url({})} /><ConfirmButton className="btn-ghost" title={tx('Withdraw this topic?')} message={tx('It leaves the list of the board and stays in the archive.')} confirmLabel={tx('Withdraw')}>{tx('Withdraw')}</ConfirmButton></form></div></details>}
      <Section title={tx('Files')}><Files supabase={supabase} type="bd_decision" id={d.id} back={url({ id: d.id })} can={manage} /></Section>
    </div></SidePanel>;
  }

  function decisionPanel(d: Decision) {
    const b = of.get(d.board_id), can = may(d.board_id), g = signState(d, signs, b, today), m = meetings.find((x) => x.id === d.meeting_id), late = isLate(d, today), back = url({ id: d.id });
    return <SidePanel wide title={d.title} sub={[d.number, bname(d.board_id)].filter(Boolean).join(' · ')} close={url({})} actions={d.number ? <Link href={`/app/reports/decisions/agenda?d=${d.id}`} className="btn-ghost"><Printer size={16} />{tx('Print')}</Link> : undefined}><div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2"><Pill tone={late ? 'danger' : STONE[d.status]}>{late ? tx('{n} days late', { n: dayDiff(d.due_on!, today) }) : DECISION_STATUS[d.status]}</Pill>{d.registry !== 'none' && <Pill tone={d.registry === 'done' ? 'ok' : 'warn'}>{d.registry === 'done' ? tx('registered on {d}', { d: fmtDay(d.registry_on) }) : tx('to be registered')}</Pill>}
        {d.decided_on && <span className="text-[13px] text-muted">{d.way === 'circulation' ? tx('decided by circulation on {d}', { d: fmtDay(d.decided_on) }) : tx('decided on {d}', { d: fmtDay(d.decided_on) })}{m ? <> · <Link href={url({ m: m.id })} scroll={false} className="hover:underline">{tx('the meeting')}</Link></> : null}</span>}</div>
      {d.body && <blockquote className="whitespace-pre-line rounded-lg border border-border bg-surface-2/50 px-4 py-3 text-[14px]">{d.body}</blockquote>}
      {!g.counts && d.status !== 'rejected' && <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[13px]">{tx('It does not count yet: a decision by circulation needs the signatures of {n} members, {a} have signed.', { n: g.need, a: g.have })}</p>}
      <Props rows={[...(d.status === 'decided' || d.status === 'done' ? [[tx('Carries it out'), people.name(d.owner_id)] as [string, any], [tx('Deadline'), d.due_on ? fmtDay(d.due_on) : '—'] as [string, any]] : []), ...(d.done_on ? [[tx('Carried out'), <>{fmtDay(d.done_on)}{d.done_note && <span className="block">{d.done_note}</span>}</>] as [string, any]] : []), ...facts(d)]} />
      {d.status === 'decided' && (can || d.owner_id === user.id) && <Section title={tx('Is it done?')}><form action={stepDecision} className="grid grid-cols-1 gap-3 sm:grid-cols-[170px_minmax(0,1fr)_auto]"><input type="hidden" name="id" value={d.id} /><input type="hidden" name="step" value="done" /><input type="hidden" name="back" value={back} />
        <Field label={tx('Day')}><DateField name="on" max={today} defaultValue={today} /></Field><Field label={tx('What was done?')} required><input name="note" required maxLength={2000} className="input" /></Field><div className="self-end"><button className="btn-gold">{tx('It is done')}</button></div></form></Section>}
      {d.registry === 'needed' && (can || d.owner_id === user.id) && <form action={stepDecision} className="flex flex-wrap items-end gap-3"><input type="hidden" name="id" value={d.id} /><input type="hidden" name="step" value="registered" /><input type="hidden" name="back" value={back} /><Field label={tx('Day of registration')}><DateField name="on" max={today} defaultValue={today} /></Field><button className="btn-ghost">{tx('It is registered')}</button></form>}
      {g.all.length > 0 && <Section title={tx('Signatures')} sub={tx('{a} of {b} signed', { a: g.have, b: g.all.length })} pad={false}><ul className="divide-y divide-border/60">{g.all.map((s) => <li key={s.person_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-[13px]"><span className="min-w-0 flex-1">{people.name(s.person_id)}{s.vote === 'against' && <span className="ms-2"><Pill tone="muted">{tx('voted against')}</Pill></span>}</span>
        {s.signed_on ? <span className="text-muted">{fmtDay(s.signed_on)}</span> : can || s.person_id === user.id ? <form action={signDecision} className="flex items-center gap-2"><input type="hidden" name="id" value={d.id} /><input type="hidden" name="person" value={s.person_id} /><input type="hidden" name="back" value={back} /><span className="w-40"><DateField name="on" min={d.decided_on ?? undefined} max={today} defaultValue={today} /></span><button className="btn-ghost !px-3 !py-1.5 text-[12px]">{tx('Has signed')}</button></form> : <Pill tone="warn">{tx('not signed')}</Pill>}</li>)}</ul></Section>}
      <Section title={tx('Files')}><Files supabase={supabase} type="bd_decision" id={d.id} back={back} can={manage} /></Section>
      {d.status === 'done' && can && <form action={stepDecision}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="step" value="reopen" /><input type="hidden" name="back" value={back} /><ConfirmButton className="btn-ghost" title={tx('Is it not done after all?')} message={tx('The decision goes back to the list of what has to be carried out.')} confirmLabel={tx('Open it again')}><TimerReset size={15} />{tx('Open it again')}</ConfirmButton></form>}
    </div></SidePanel>;
  }

  function meetingPanel(m: Meeting | null, b: Board) {
    const can = may(b.id), topics = list.filter((d) => d.board_id === b.id && d.status === 'waiting').sort(byDay), made = m ? list.filter((d) => d.meeting_id === m.id) : [], vote = voters(b), here = m ? vote.filter((x) => m.present.includes(x.person_id)).length : 0, need = majority(vote.length), past = m && !m.held && m.on_day <= today;
    return <SidePanel wide title={m ? `${b.name}, ${fmtDay(m.on_day)}` : tx('Plan a meeting')} sub={m ? (m.held ? tx('{a} of {b} members were there', { a: here, b: vote.length }) : m.place) : b.name} close={url({})} actions={m && !m.held ? <Link href={`/app/reports/decisions/agenda?m=${m.id}`} className="btn-ghost"><FileText size={16} />{tx('Agenda')}</Link> : undefined}><div className="space-y-5">
      {m?.held && here < need && <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[13px]">{tx('Too few members were there. A valid decision needs {n} of {all} members.', { n: need, all: vote.length })}</p>}
      {m?.held && m.minutes && <p className="whitespace-pre-line text-[13px]">{m.minutes}</p>}
      {m && !m.held && <div className="flex flex-wrap items-center gap-3"><CopyText text={invitation(b, m, topics)} label={tx('Copy the invitation')} /><span className="text-[12px] text-muted">{tx('Day, place and agenda, ready to paste into a message')}</span></div>}
      {m?.held && (made.length > 0 ? <Section title={tx('Decisions of this meeting')} n={made.length} pad={false}><ul className="divide-y divide-border/60">{made.map((d) => <li key={d.id}><Link href={url({ id: d.id })} scroll={false} className="flex items-center gap-3 px-4 py-2.5 text-[13px] hover:bg-surface-2/50"><span className="min-w-0 flex-1 truncate"><b className="font-medium">{d.title}</b> <span className="text-muted">{d.number}</span></span><Pill tone={isLate(d, today) ? 'danger' : STONE[d.status]}>{DECISION_STATUS[d.status]}</Pill></Link></li>)}</ul></Section> : <p className="text-[13px] text-muted">{tx('No decision was recorded in this meeting.')}</p>)}
      {topics.length > 0 && <Section title={m?.held ? tx('Topics that still wait') : tx('On the agenda')} n={topics.length} pad={false}><ul className="divide-y divide-border/60">{topics.map((d) => <li key={d.id}><Link href={url({ id: d.id })} scroll={false} className="flex items-center gap-3 px-4 py-2.5 text-[13px] hover:bg-surface-2/50"><span className="min-w-0 flex-1 truncate font-medium">{d.title}</span>{d.needed_on && <span className="text-[12px] text-muted">{tx('needed by {d}', { d: fmtDay(d.needed_on) })}</span>}</Link></li>)}</ul></Section>}
      {can && <Section title={!m ? tx('Day and place') : past ? tx('How was it?') : tx('Correct the record')} sub={past ? tx('Mark who was there; then write what became of each topic') : undefined}><form action={saveMeeting} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{m && <input type="hidden" name="id" value={m.id} />}<input type="hidden" name="board" value={b.id} />
        <Field label={tx('Day')} required><DateField name="on" required defaultValue={m?.on_day ?? beat.get(b.id)?.due ?? addDays(today, 7)} /></Field><Field label={tx('Place')}><input name="place" maxLength={200} defaultValue={m?.place ?? meetings.filter((x) => x.board_id === b.id && x.place).at(-1)?.place ?? ''} className="input" /></Field>
        {(past || m?.held) && <><label className="flex items-center gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="held" defaultChecked />{tx('The meeting was held')}</label>
          <Field label={tx('Who was there?')} wide><span className="grid grid-cols-1 gap-1.5 pt-1 text-[13px] sm:grid-cols-2">{b.members.map((x) => <label key={x.person_id} className="flex items-center gap-2"><input type="checkbox" name="present" value={x.person_id} defaultChecked={m!.held ? m!.present.includes(x.person_id) : true} />{people.name(x.person_id)}{x.duty !== 'member' && <span className="text-muted">({DUTY[x.duty]})</span>}</label>)}</span></Field>
          <Field label={tx('What was talked about?')} wide><textarea name="minutes" rows={4} maxLength={8000} defaultValue={m!.minutes ?? ''} className="input" /></Field></>}
        <div className="sm:col-span-2 sm:text-end"><button className={!m || past ? 'btn-gold' : 'btn-ghost'}>{!m ? tx('Plan it') : tx('Save')}</button></div></form></Section>}
      {m && <Section title={tx('Files')}><Files supabase={supabase} type="bd_meeting" id={m.id} back={url({ m: m.id })} can={manage} /></Section>}
    </div></SidePanel>;
  }

  function boardForm(b: Board | null) {
    const rows = [...(b?.members ?? []), ...Array.from({ length: Math.max(3, 8 - (b?.members.length ?? 0)) }, () => null)];
    return <form action={saveBoard} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label={tx('Name')} required><input name="name" required maxLength={120} defaultValue={b?.name ?? ''} className="input" /></Field><Field label={tx('Short code')} required hint={tx('Stands before the number, as in YK-2026/01')}><input name="short" required maxLength={16} defaultValue={b?.short ?? ''} className="input uppercase" /></Field>
      <Field label={tx('Kind')}><Select name="kind" defaultValue={b?.kind ?? 'committee'} className="input">{(Object.keys(BOARD_KIND) as Board['kind'][]).map((k) => <option key={k} value={k}>{BOARD_KIND[k]}</option>)}</Select></Field><Field label={tx('Project')} hint={tx('For the committee of one site')}><ProjectSelect list={projects.live} value={b?.project_id} none={tx('The company')} /></Field>
      <Field label={tx('Meets at least every … days')} hint={tx('An OHS committee on a construction site: at least once a month')}><input name="every" type="number" min={7} max={400} defaultValue={b?.every_days ?? ''} className="input" /></Field><Field label={tx('Note')}><input name="note" maxLength={500} defaultValue={b?.note ?? ''} className="input" /></Field>
      <Field label={tx('Members')} required wide><span className="block space-y-2">{rows.map((m, i) => <span key={m?.person_id ?? `x${i}`} className="grid grid-cols-[minmax(0,1fr)_130px] gap-2"><PeopleSelect name="person" list={people.list} value={m?.person_id ?? null} /><select name="duty" defaultValue={m?.duty ?? (b || i ? 'member' : 'chair')} aria-label={tx('Duty')} className="input">{(['chair', 'member', 'secretary'] as const).map((k) => <option key={k} value={k}>{DUTY[k]}</option>)}</select></span>)}</span></Field>
      {b && <label className="flex items-center gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="active" defaultChecked={b.is_active} />{tx('This board is at work')}</label>}
      <div className="sm:col-span-2 sm:text-end"><button className="btn-gold">{tx('Save')}</button></div>{b && <input type="hidden" name="id" value={b.id} />}
    </form>;
  }
}
