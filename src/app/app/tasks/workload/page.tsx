import Link from 'next/link';
import { AlarmClockOff, CalendarClock, UserRoundX, UsersRound } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import { Bar, Empty, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { requireActive } from '@/lib/session';
import { shortDay } from '@/lib/supply-chain';
import { todayIst } from '@/lib/day';
import { loadAway, loadHolidays, loadLoad } from '@/lib/supply-gaps-server';
import { freqText } from '@/lib/tasks';
import { sys, tx } from '@/lib/tx';
import { forgotten, fullness, level, people as persons, spareHours, weeksFrom, WEEKS, type Card, type Person, type Week } from '@/lib/workload';
import SelectAll from '../../dcc/SelectAll';
import { Avatar, Head } from '../ui';
import { handOut } from './actions';

type SP = { v?: string; s?: string; who?: string };
const TONE = { over: 'danger', full: 'warn', free: 'ok' } as const, SHOWN = 200;
const hrs = (n: number) => fmtNum(n, n % 1 && n < 10 ? 1 : 0);

/** Who carries too much, and which cards nobody carries. */
export default async function Workload(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), weeks = weeksFrom(today), last = addDays(weeks[WEEKS - 1], 6);
  const [load, away, off, team] = await Promise.all([loadLoad(supabase), loadAway(supabase, today, last), loadHolidays(supabase, today, last), loadPeople(supabase)]);
  const view = ['rules', 'loose', 'old'].includes(sp.v ?? '') ? sp.v! : 'people', everybody = persons(load.cards, away, off, today, team.list.map((p) => p.id)), list = everybody.filter((p) => p.cards.length);
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, s: sp.s, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/tasks/workload${q ? `?${q}` : ''}`; };
  const rules = load.rules.filter((r) => r.free > 0 || r.open > 1), copies = load.rules.reduce((a, r) => a + r.free, 0), old = [...load.cards, ...load.loose].filter((c) => forgotten(c, today)), over = list.filter((p) => fullness(p) > 1.1), late = list.reduce((a, p) => a + p.late.length, 0), unknown = list.reduce((a, p) => a + p.unknown, 0);
  const pile: Card[] = view === 'old' ? old : load.loose, spaces = [...new Set((view === 'rules' ? rules : pile).map((x) => x.space))].sort(), at = sp.s && spaces.includes(sp.s) ? sp.s : null;
  const cards = pile.filter((c) => !at || c.space === at).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9')), shownRules = rules.filter((r) => !at || r.space === at), one = everybody.find((p) => p.id === sp.who) ?? null;
  const free = new Map(everybody.map((p) => [p.id, spareHours(p)])), givers = [...team.list].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const head = (i: number) => (i === 0 ? tx('This week') : i === 1 ? tx('Next week') : `${shortDay(weeks[i])} – ${shortDay(addDays(weeks[i], 6))}`);
  const cell = (w: Week) => (w.room || w.hours ? <><span className={`block text-end text-[12px] tabular-nums ${w.hours > w.room * 1.1 ? 'font-semibold text-danger' : 'text-muted'}`}>{hrs(w.hours)} / {hrs(w.room)} {tx('h')}</span><span className="mt-1 block"><Bar value={Math.min(w.hours, w.room || w.hours)} max={w.room || w.hours} tone={TONE[level(w)]} /></span></> : <span className="block text-end text-[12px] text-muted">{w.away ? tx('on leave') : '—'}</span>);
  const Give = ({ name, back, piles }: { name: 'card' | 'rule'; back: string; piles?: boolean }) => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/70 px-4 py-2.5"><SelectAll name={name} />
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2"><select name="to" defaultValue="" aria-label={tx('Give to')} className="input !w-64"><option value="">{tx('Give to…')}</option>{givers.map((p) => <option key={p.id} value={p.id}>{p.name} · {tx('{n} h free', { n: hrs(free.get(p.id) ?? 0) })}</option>)}</select>
        <button className="btn-gold">{tx('Give')}</button>{piles && <ConfirmButton className="btn-ghost" name="do" value="newest" title={tx('Leave only the newest copy open?')} message={tx('The older open copies of the chosen routines are closed as skipped. From now on a new copy replaces the one before it. The history stays.')} confirmLabel={tx('Close the older copies')}>{tx('Keep only the newest')}</ConfirmButton>}</span><input type="hidden" name="back" value={back} /></div>);
  const line = (c: Card, owner: boolean) => { const gone = c.due ? dayDiff(c.due, today) : 0; return (
    <li key={c.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 text-[13px]"><input type="checkbox" name="card" value={c.id} aria-label={c.title} />
      <span className="min-w-0"><Link href={`/app/tasks/i/${c.key}`} className="block truncate hover:text-gold">{c.title}</Link><span className="block truncate text-[12px] text-muted">{[c.key, owner && c.who ? team.name(c.who) : '', c.mins ? `${hrs(c.mins / 60)} ${tx('h')}` : ''].filter(Boolean).join(' · ')}</span></span>
      <span className={`text-end text-[12px] ${gone > 0 ? 'text-danger' : 'text-muted'}`}>{c.due ? fmtDay(c.due) : tx('no date')}{gone > 0 && <span className="block">{tx('{n} days late', { n: gone })}</span>}</span></li>); };
  return (
    <div>
      <Head kicker={tx('Overview')} title={tx('Workload')} sub={tx('Hours of the open cards against the days each person is at work, and the cards nobody carries.')} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Cards without an owner')} value={load.loose.length + copies} icon={UserRoundX} tone={load.loose.length + copies ? 'warn' : 'ok'} href={url({ v: copies ? 'rules' : 'loose', s: undefined })} sub={copies ? tx('{n} of them are copies of routines', { n: fmtNum(copies, 0) }) : tx('every routine has an owner')} />
          <Stat label={tx('People with too much work')} value={over.length} icon={UsersRound} tone={over.length ? 'danger' : 'ok'} href={url({ v: undefined, s: undefined })} sub={tx('of {n} people with cards, in four weeks', { n: list.length })} />
          <Stat label={tx('Late cards')} value={late} icon={CalendarClock} tone={late ? 'warn' : 'ok'} href={url({ v: undefined, s: undefined })} sub={tx('with an owner and past their date')} />
          <Stat label={tx('Forgotten cards')} value={old.length} icon={AlarmClockOff} href={url({ v: 'old', s: undefined })} sub={tx('a month late and untouched for a month')} />
        </StatGrid>
        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k === 'people' ? undefined : k, s: undefined })} tabs={[{ k: 'people', l: tx('By person'), n: list.length }, { k: 'rules', l: tx('Routines that pile up'), n: rules.length, tone: rules.length ? 'warn' : 'muted' }, { k: 'loose', l: tx('Without an owner'), n: load.loose.length, tone: load.loose.length ? 'warn' : 'muted' }, { k: 'old', l: tx('Forgotten'), n: old.length, tone: 'muted' }]} /></div>
          {view !== 'people' && spaces.length > 1 && <form className="flex items-center gap-2 border-b border-border/70 px-4 py-2.5" data-nodraft><input type="hidden" name="v" value={view} /><select name="s" defaultValue={at ?? ''} aria-label={tx('Space')} className="input !w-56"><option value="">{tx('All spaces')}</option>{spaces.map((s) => <option key={s}>{s}</option>)}</select><button className="btn-ghost">{tx('Show')}</button></form>}
          {view === 'people' ? (list.length ? <>
            <div className="hidden grid-cols-[minmax(0,1fr)_110px_repeat(4,112px)] gap-x-4 border-b border-border/70 px-4 py-2 text-[12px] text-muted lg:grid"><span>{tx('Person')}</span><span className="text-end">{tx('Open cards')}</span>{weeks.map((w, i) => <span key={w} className="text-end">{head(i)}</span>)}</div>
            <ul className="divide-y divide-border/60">{list.map((p) => (
              <li key={p.id}><Link href={url({ who: p.id })} scroll={false} className={`grid grid-cols-[minmax(0,1fr)_110px] items-center gap-x-4 px-4 py-2.5 text-[13px] hover:bg-surface-2/50 lg:grid-cols-[minmax(0,1fr)_110px_repeat(4,112px)] ${one?.id === p.id ? 'bg-gold/10' : ''}`}>
                <span className="flex min-w-0 items-center gap-2.5"><Avatar name={team.name(p.id)} size={28} /><span className="min-w-0"><b className="block truncate font-medium">{team.name(p.id)}</b><span className="block truncate text-[12px] text-muted"><span className="lg:hidden">{tx('{n} cards', { n: p.cards.length })}{p.late.length ? ` · ${tx('{n} late', { n: p.late.length })}` : ''}</span><span className="hidden lg:inline">{team.list.find((x) => x.id === p.id)?.title ?? ''}</span></span></span></span>
                <span className="hidden text-end tabular-nums lg:block">{p.cards.length}{p.late.length > 0 && <span className="block text-[12px] text-danger">{tx('{n} late', { n: p.late.length })}</span>}</span>{p.weeks.map((w, i) => <span key={w.from} className={i ? 'hidden lg:block' : ''}>{cell(w)}</span>)}</Link></li>))}</ul>
            <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('A day has 8 hours; weekends, holidays and approved leave are taken off. What is late counts in this week.')}{unknown > 0 && ` ${tx('{n} cards without hours are not in the bars; the time class of the card is enough.', { n: unknown })}`}</p></> : <Empty title={tx('Nobody has an open card')} />)
          : view === 'rules' ? (shownRules.length ? <form action={handOut}><Give name="rule" back={url({})} piles /><p className="px-4 pt-3 text-[12px] text-muted">{tx('Every one of these opens a new card on its day although the earlier copies are still open.')}</p>
            <ul className="mt-1 divide-y divide-border/60">{shownRules.map((r) => (
              <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 text-[13px] lg:grid-cols-[auto_minmax(0,1fr)_230px_170px]">{r.mine ? <input type="checkbox" name="rule" value={r.id} aria-label={r.title} /> : <span className="w-[13px]" />}
                <span className="min-w-0"><b className="block truncate font-medium">{r.title}</b><span className="block truncate text-[12px] text-muted">{[r.space, sys(r.space_name)].join(' · ')}</span></span><span className="hidden truncate text-[12px] text-muted lg:block">{freqText({ freq: r.freq, weekdays: r.weekdays, at_time: r.at })}{r.active ? '' : ` · ${tx('switched off')}`}</span>
                <span className="text-end"><b className="tabular-nums">{tx('{n} open copies', { n: r.open })}</b><span className="block text-[12px] text-muted">{r.who ? team.name(r.who) : tx('nobody owns it')}</span></span></li>))}</ul></form> : <Empty title={tx('No routine piles up')} />)
          : cards.length ? <form action={handOut}><Give name="card" back={url({})} /><ul className="divide-y divide-border/60">{cards.slice(0, SHOWN).map((c) => line(c, view === 'old'))}</ul>{cards.length > SHOWN && <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('The first {n} of {total} are listed.', { n: SHOWN, total: cards.length })}</p>}</form>
          : <Empty title={view === 'old' ? tx('No card is forgotten') : tx('Every card has an owner')} />}
        </div>
      </div>
      {one && <PersonPanel p={one} />}
    </div>
  );

  function PersonPanel({ p }: { p: Person }) {
    const list = [...p.cards].sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
    return (
      <SidePanel wide title={team.name(p.id)} sub={[team.list.find((x) => x.id === p.id)?.title, tx('{n} cards', { n: p.cards.length }), p.late.length ? tx('{n} late', { n: p.late.length }) : ''].filter(Boolean).join(' · ')} close={url({ who: undefined })}>
        <div className="space-y-5">
          <Section title={tx('Four weeks')} sub={tx('Hours of the cards / hours at work')}><div className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4">{p.weeks.map((w, i) => <div key={w.from}><p className="mb-1 text-[12px] text-muted">{head(i)}</p>{cell(w)}{w.away > 0 && w.room > 0 && <p className="mt-1 text-[12px] text-muted">{tx('{n} days on leave', { n: w.away })}</p>}</div>)}</div></Section>
          {list.length > 0 && <Section title={tx('Open cards')} pad={false}><form action={handOut}><Give name="card" back={url({ who: p.id })} /><ul className="divide-y divide-border/60">{list.slice(0, SHOWN).map((c) => line(c, false))}</ul></form></Section>}
        </div></SidePanel>);
  }
}
