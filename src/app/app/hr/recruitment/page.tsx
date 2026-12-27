import Link from 'next/link';
import { CalendarX2, Hourglass, Inbox, UserCheck, UserSearch } from 'lucide-react';
import DateField from '@/components/DateField';
import { Bar, Empty, Field, Pill, Section, SidePanel, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { loadProjects } from '@/lib/design-server';
import { found, OSTATUS_NAME, running, SOURCE_NAME, STAGE_NAME, STAGES, waits, type Candidate, type Opening, type OStatus, type Stage } from '@/lib/people-plan';
import { loadCandidates, loadOpenings, loadTradeTitles, tradeNames } from '@/lib/people-plan-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { Left, PeopleSelect, ProjectSelect } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { addCandidates, askPeople, moveCandidate, saveOpening } from '../plan-actions';
import { numberInput } from '@/lib/number';

type SP = { s?: string; id?: string; ask?: string; p?: string; t?: string; n?: string; on?: string; cand?: string; mine?: string };
const TONE: Record<Stage, Tone> = { new: 'info', talk: 'gold', offer: 'warn', hired: 'ok', refused: 'muted' };
const NEXT: Partial<Record<Stage, Stage>> = { new: 'talk', talk: 'offer', offer: 'hired' };

/** Openings from "we need people" to the personnel card: who is still missing, who waits for an answer, who said yes. */
export default async function Recruitment(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive();
  const today = todayIst(), [openings, projects, people, rights, titles] = await Promise.all([loadOpenings(supabase), loadProjects(supabase), loadPeople(supabase), loadRights(supabase, 'hr'), loadTradeTitles(supabase)]);
  const sees = rights.has('hr.recruitment.view'), can = rights.has('hr.recruitment.change'), ask = rights.has('hr.openings.create'), cards = rights.has('hr.employees.create'), cands = sees ? await loadCandidates(supabase) : [];
  const trade = tradeNames(), status = (['asked', 'open', 'filled', 'cancelled'] as OStatus[]).find((s) => s === sp.s) ?? 'open', count = (s: OStatus) => openings.filter((o) => o.status === s).length;
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ s: sp.s, mine: sp.mine, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/hr/recruitment${x.size ? `?${x}` : ''}`; }, place = (o: Opening) => { const p = projects.of(o.project_id); return p ? `${p.job_no} · ${p.name}` : tx('Head office'); };
  const open = openings.filter((o) => o.status === 'open'), missing = open.reduce((a, o) => a + Math.max(0, o.people - found(o, cands)), 0), late = open.filter((o) => o.needed_on < today), quiet = cands.filter((c) => waits(c, today) && open.some((o) => o.id === c.opening_id));
  const list = openings.filter((o) => o.status === status && (!sp.mine || o.owner_id === user.id || o.created_by === user.id)).sort((a, b) => (status === 'open' || status === 'asked' ? a.needed_on.localeCompare(b.needed_on) : (b.closed_on ?? '').localeCompare(a.closed_on ?? '')));
  const sel = openings.find((o) => o.id === sp.id), mine = cands.filter((c) => c.opening_id === sel?.id), one = mine.find((c) => c.id === sp.cand), back = <input type="hidden" name="back" value={url({ id: sel?.id })} />;
  const wanted = titles.filter((t) => t.trade === sp.t).map((t) => t.title)[0], state = (c: Candidate) => c.forgotten ? tx('details deleted') : [c.phone, SOURCE_NAME[c.source]].filter(Boolean).join(' · ');
  return (
    <div>
      <PageTitle title={tx('Recruitment')} sub={tx('From “we need people” to the personnel card')}>
        <Link href="/app/hr/headcount" className="btn-ghost">{tx('Headcount plan')}</Link>
        {ask && <Link href={url({ ask: '1' })} scroll={false} className="btn-gold">{tx('Ask for people')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('People we look for')} value={sees ? missing : open.reduce((a, o) => a + o.people, 0)} icon={UserSearch} sub={tx('{n} openings', { n: open.length })} href={url({ s: undefined })} />
          <Stat label={tx('Waiting for a decision')} value={count('asked')} icon={Inbox} tone={count('asked') ? 'gold' : undefined} sub={count('asked') ? tx('a site asked, nobody answered yet') : tx('nothing waits')} href={url({ s: 'asked' })} />
          <Stat label={tx('The day has passed')} value={late.length} icon={CalendarX2} tone={late.length ? 'danger' : undefined} sub={late.length ? tx('people should have started') : tx('all in time')} />
          {sees ? <Stat label={tx('No answer for a week')} value={quiet.length} icon={Hourglass} tone={quiet.length ? 'warn' : undefined} sub={tx('good people do not wait long')} /> : <Stat label={tx('Found')} value={count('filled')} icon={UserCheck} sub={tx('openings closed')} />}
        </StatGrid>
        <Section pad={false}>
          <StatusTabs cur={status} href={(k) => url({ s: k === 'open' ? undefined : k })} tabs={(['asked', 'open', 'filled', 'cancelled'] as OStatus[]).map((k) => ({ k, l: OSTATUS_NAME[k], n: count(k) }))} />
          {list.length ? <ul className="divide-y divide-border/60">{list.map((o) => { const got = found(o, cands), run = cands.filter((c) => c.opening_id === o.id && running(c)), wait = run.filter((c) => waits(c, today)).length; return (
            <li key={o.id}><Link href={url({ id: o.id })} scroll={false} className="grid grid-cols-1 items-center gap-x-5 gap-y-1.5 px-4 py-3 hover:bg-gold/5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_170px_200px]">
              <span className="min-w-0"><span className="block text-[14px] font-medium">{tx('{n} people', { n: o.people })} · {o.title}</span><span className="block text-[12px] text-muted">{o.number} · {place(o)}</span></span>
              {sees && status !== 'asked' && status !== 'cancelled' ? <span><Bar value={got} max={o.people} tone={got >= o.people ? 'ok' : 'gold'} ticks={false} /><span className="mt-1 block text-[12px] text-muted">{tx('{a} of {b} found', { a: got, b: o.people })}{run.length > 0 && status === 'open' && ` · ${tx('{n} in talks', { n: run.length })}`}</span></span> : <span className="truncate text-[13px] text-muted">{status === 'cancelled' ? o.answer : o.detail ?? ''}</span>}
              <span className="text-[13px]">{status === 'open' ? <Left days={dayDiff(today, o.needed_on)} /> : <span className="text-muted">{status === 'asked' ? tx('from {d}', { d: fmtDay(o.needed_on) }) : fmtDay(o.closed_on)}</span>}</span>
              <span className="text-[12px] text-muted lg:text-end">{status === 'asked' ? tx('asked by {n}', { n: people.name(o.created_by) }) : o.owner_id ? people.name(o.owner_id) : ''}{wait > 0 && <span className="block text-warn">{tx('{n} wait for an answer', { n: wait })}</span>}</span></Link></li>); })}</ul>
            : <Empty compact title={status === 'open' ? tx('Nobody is being looked for') : tx('Nothing here')} text={status === 'open' && ask ? tx('A site manager or a department head asks for people; Human Resources decides and looks for them.') : undefined} />}
        </Section>
      </div>

      {sp.ask && ask && <SidePanel title={tx('Ask for people')} sub={tx('Human Resources decides. You hear the answer here.')} close={url({ ask: undefined })}>
        <form action={askPeople} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={tx('Job title')} required wide><input name="title" required maxLength={120} list="titles" defaultValue={wanted ?? ''} className="input" /><datalist id="titles">{titles.map((t) => <option key={t.title} value={t.title} />)}</datalist></Field>
          <Field label={tx('How many')} required><input name="people" required inputMode="numeric" defaultValue={sp.n ?? 1} className="input" /></Field>
          <Field label={tx('Needed from')} required><DateField name="needed_on" required defaultValue={sp.on ?? ''} /></Field>
          <Field label={tx('Project')} hint={tx('Leave it empty for the head office')}><ProjectSelect list={projects.live} value={sp.p} /></Field>
          <Field label={tx('Why')}><select name="reason" className="input"><option value="new">{tx('The work grows')}</option><option value="replace">{tx('Somebody left')}</option></select></Field>
          <Field label={tx('What they must be able to do')} wide><textarea name="detail" rows={3} maxLength={1000} className="input" /></Field>
          <button className="btn-gold sm:col-span-2">{tx('Send')}</button></form>
      </SidePanel>}

      {sel && !sp.ask && <SidePanel wide={sees} title={`${sel.title} · ${tx('{n} people', { n: sel.people })}`} sub={`${sel.number} · ${place(sel)}${sel.trade ? ` · ${trade(sel.trade)}` : ''}`} close={url({ id: undefined })}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3 text-[13px]"><Pill tone={sel.status === 'filled' ? 'ok' : sel.status === 'asked' ? 'warn' : sel.status === 'open' ? 'gold' : 'muted'}>{OSTATUS_NAME[sel.status]}</Pill><span className="text-muted">{tx('needed from {d}', { d: fmtDay(sel.needed_on) })} · {sel.reason === 'new' ? tx('The work grows') : tx('Somebody left')} · {tx('asked by {n}', { n: people.name(sel.created_by) })}</span></div>
          {sel.detail && <p className="text-[14px]">{sel.detail}</p>}{sel.answer && <p className="rounded-xl border border-border bg-surface-2/50 px-3 py-2 text-[13px]">{sel.answer}</p>}
          {can && sel.status === 'asked' && <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <form action={saveOpening} className="space-y-2 rounded-xl border border-border p-3"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="status" value="open" /><input type="hidden" name="back" value={url({ s: undefined, id: sel.id })} /><Field label={tx('Who looks for them')}><PeopleSelect name="owner_id" list={people.list} value={user.id} /></Field><button className="btn-gold w-full">{tx('Yes, start looking')}</button></form>
            <form action={saveOpening} className="space-y-2 rounded-xl border border-border p-3"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="status" value="cancelled" />{back}<Field label={tx('Reason')} required><input name="answer" required maxLength={500} className="input" /></Field><button className="btn-ghost w-full">{tx('Turn it down')}</button></form></div>}
          {!sees && sel.status !== 'asked' && <p className="text-[13px] text-muted">{tx('Candidates are seen by Human Resources only.')}</p>}

          {sees && sel.status !== 'asked' && (mine.length > 0 || sel.status === 'open') && <div className="space-y-4">{STAGES.map((st) => { const xs = mine.filter((c) => c.stage === st).sort((a, b) => a.stage_on.localeCompare(b.stage_on)); if (!xs.length) return null; const body = (
            <ul className="divide-y divide-border/60">{xs.map((c) => <li key={c.id} className="py-2"><div className="flex min-h-[40px] flex-wrap items-center gap-x-3 gap-y-1"><span className="min-w-0 flex-1"><span className="block text-[14px] font-medium">{c.name}</span><span className="block text-[12px] text-muted">{state(c)}{c.note && ` · ${c.note}`}</span></span>
              <span className={`text-[12px] ${waits(c, today) ? 'text-warn' : 'text-muted'}`}>{running(c) ? tx('{n} days', { n: dayDiff(c.stage_on, today) }) : fmtDay(c.stage_on)}</span>
              {c.employee_id ? <Link href={`/app/hr?id=${c.employee_id}`} className="text-[12px] text-gold hover:underline">{tx('Personnel card')} →</Link> : can && !c.forgotten && (running(c) || (c.stage === 'hired' && cards)) && <Link href={url({ id: sel.id, cand: c.id === sp.cand ? undefined : c.id })} scroll={false} className="btn-ghost">{c.stage === 'hired' ? tx('Open the card') : tx('Next step')}</Link>}</div>
              {one?.id === c.id && can && <div className="mt-2 grid grid-cols-1 gap-3 rounded-xl border border-border p-3 sm:grid-cols-2">
                {(c.stage === 'offer' || c.stage === 'hired') && cards ? <form action={moveCandidate} className="space-y-2"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="stage" value="hired" />{back}<Field label={tx('First day of work')} required><DateField name="start_on" required defaultValue={sel.needed_on > today ? sel.needed_on : ''} /></Field><Field label={tx('Personnel number')} hint={tx('Left empty: the next free number')}><input name="reg_no" maxLength={30} className="input" /></Field><button className="btn-gold w-full">{tx('Said yes, open the card')}</button></form>
                  : <form action={moveCandidate} className="space-y-2"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="stage" value={NEXT[c.stage]} />{back}<Field label={tx('Note')}><input name="note" maxLength={1000} defaultValue={c.note ?? ''} className="input" /></Field><button className="btn-gold w-full">{STAGE_NAME[NEXT[c.stage]!]}</button>{c.stage === 'offer' && <p className="text-[12px] text-muted">{tx('The personnel card is opened by somebody who may add employees.')}</p>}</form>}
                {c.stage !== 'hired' && <form action={moveCandidate} className="space-y-2"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="stage" value="refused" />{back}<Field label={tx('Who said no')}><select name="refused_by" className="input"><option value="us">{tx('We did')}</option><option value="them">{tx('The candidate')}</option></select></Field><Field label={tx('Reason')}><input name="note" maxLength={1000} defaultValue={c.note ?? ''} className="input" /></Field><button className="btn-ghost w-full">{STAGE_NAME.refused}</button></form>}</div>}</li>)}</ul>);
            return st === 'refused' ? <details key={st} className="border-t border-border/60 pt-3"><summary className="cursor-pointer text-[13px] text-muted">{STAGE_NAME[st]} · {xs.length}</summary>{body}</details> : <div key={st}><p className="flex items-center gap-2 text-[12px] font-semibold"><Pill tone={TONE[st]}>{STAGE_NAME[st]}</Pill><span className="text-muted">{xs.length}</span></p>{body}</div>; })}
            {!mine.length && <p className="text-[13px] text-muted">{tx('No candidate yet.')}</p>}</div>}
          {can && sel.status === 'open' && <>
            <details className="rounded-xl border border-border p-3" open={!mine.length}><summary className="cursor-pointer text-[14px] font-medium">{tx('Add candidates')}</summary>
              <form action={addCandidates} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="opening_id" value={sel.id} />{back}<Field label={tx('Name and phone, one per line')} wide hint={tx('Two columns pasted from Excel also work.')}><textarea name="names" rows={3} required className="input" /></Field><Field label={tx('How they came')}><select name="source" className="input">{Object.entries(SOURCE_NAME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><button className="btn-ghost self-end">{tx('Add')}</button></form></details>
            <details className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-[14px] font-medium">{tx('Change the opening')}</summary>
              <form action={saveOpening} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={sel.id} />{back}<Field label={tx('How many')}><input name="people" inputMode="numeric" defaultValue={numberInput(sel.people)} className="input" /></Field><Field label={tx('Needed from')}><DateField name="needed_on" defaultValue={sel.needed_on} /></Field><Field label={tx('Who looks for them')} wide><PeopleSelect name="owner_id" list={people.list} value={sel.owner_id} /></Field><Field label={tx('What they must be able to do')} wide><textarea name="detail" rows={2} defaultValue={sel.detail ?? ''} className="input" /></Field><button className="btn-ghost sm:col-span-2">{tx('Save')}</button></form>
              <form action={saveOpening} className="mt-2"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="status" value="filled" />{back}<button className="btn-ghost w-full">{tx('Enough people, close it')}</button></form></details></>}
          {can && <p className="text-[12px] text-muted">{tx('Names and phone numbers of people who do not start are deleted by themselves after {n} days.', { n: 180 })}</p>}
        </div>
      </SidePanel>}
    </div>
  );
}
