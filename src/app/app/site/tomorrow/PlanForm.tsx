'use client';
import { useMemo, useState } from 'react';
import { AlertTriangle, CircleCheck, OctagonX, Plus, Save, Send, X } from 'lucide-react';
import CopyText from '@/components/CopyText';
import Link from '@/components/Link';
import { Pill, Section } from '@/components/ui';
import { clashes, planText, type Clash, type DayFacts, type PlanRow } from '@/lib/day-plan';
import { PERMIT_TYPE } from '@/lib/site-day';
import { tx } from '@/lib/tx';
import { saveDayPlan } from './actions';

// Without its little clock the time fits beside "AM".
const HOUR = '[&::-webkit-calendar-picker-indicator]:hidden', GRID = 'lg:grid-cols-[minmax(0,200px)_64px_minmax(0,1.6fr)_minmax(0,1fr)_116px_116px_32px] lg:gap-x-2', small = 'input !h-7 !min-h-0 !w-44 !py-0 !text-[12px]';
const digits = (v: string) => Math.min(2000, Number(v.replace(/\D/g, '').slice(0, 5)) || 0);

/** The whole day on one page: a block per crew, and beside it what does not fit together, while it is being written. */
export default function PlanForm({ project, day, head, facts, start, note: said, suggested, sent, write, children }: { project: string; day: string; head: string; facts: DayFacts; start: PlanRow[]; note: string; suggested: boolean; sent: boolean; write: boolean; children: React.ReactNode }) {
  const [rows, setRows] = useState<PlanRow[]>(start), [note, setNote] = useState(said), [touched, setTouched] = useState(false), [own, setOwn] = useState<Set<number>>(new Set());   // rows added by hand: their crew is typed
  const all = useMemo(() => clashes(rows, facts, day, project), [rows, facts, day, project]), bad = all.filter((c) => c.bad).length;
  const change = (i: number, o: Partial<PlanRow>) => { setTouched(true); setRows(rows.map((r, k) => (k === i ? { ...r, ...o } : r))); };
  const drop = (i: number) => { setTouched(true); setRows(rows.filter((_, x) => x !== i)); setOwn(new Set([...own].filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)))); };
  const work = (i: number, text: string) => change(i, { work: text, activity: facts.works.find((w) => w.name === text)?.id ?? null });
  const machine = (id: string) => facts.machines.find((m) => m.id === id), known = (c: string) => facts.crews.find((x) => x.crew === c);
  const people = rows.reduce((a, r) => a + (r.crew.trim() ? r.people : 0), 0), box = 'input !min-h-0 !py-1.5', dis = !write;
  return (
    <form action={saveDayPlan} className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]" data-nodraft>
      <input type="hidden" name="project" value={project} /><input type="hidden" name="day" value={day} /><input type="hidden" name="rows" value={JSON.stringify(rows)} />
      <datalist id="plan-works">{facts.works.map((w) => <option key={w.id} value={w.name}>{w.code}</option>)}</datalist>
      <datalist id="plan-crews">{facts.crews.map((c) => <option key={c.crew} value={c.crew} />)}</datalist>
      <Section title={tx('Crews of the day')} n={rows.length} sub={suggested ? tx('Suggested from the last day on site: change what is different, then save') : undefined} pad={false}
        action={<span className="text-[12px] tabular-nums text-muted">{tx('{n} people', { n: people })}</span>}>
        <div className={`hidden ${GRID} border-b border-border px-4 py-2 text-[11px] text-muted lg:grid`}><span>{tx('Crew')}</span><span>{tx('People')}</span><span>{tx('Work to do')}</span><span>{tx('Place')}</span><span>{tx('Start')}</span><span>{tx('End')}</span><span /></div>
        <ul className="divide-y divide-border/60">{rows.map((r, i) => { const mine = all.filter((c) => c.rows.includes(i)), k = known(r.crew), fixed = !own.has(i) && !!k; return (
          <li key={i} className={`grid grid-cols-[minmax(0,1fr)_72px_32px] items-start gap-x-2 gap-y-1.5 px-4 py-2.5 ${GRID}`}>
            <div className="min-w-0 lg:row-span-2">{fixed ? <p className="text-[13px] font-medium leading-snug lg:pt-1.5">{r.crew}</p> : <input className={`${box} font-medium`} list="plan-crews" value={r.crew} disabled={dis} aria-label={tx('Crew')} placeholder={tx('Which crew')} onChange={(e) => change(i, { crew: e.target.value })} />}
              {k && <p className="mt-0.5 text-[11px] leading-snug text-muted">{k.firm ? `${k.firm} · ` : ''}{tx('{n} came the last time', { n: k.people })}</p>}</div>
            <input className={`${box} text-end tabular-nums`} inputMode="numeric" value={r.people ? String(r.people) : ''} placeholder="0" disabled={dis} aria-label={tx('People')} onChange={(e) => change(i, { people: digits(e.target.value) })} />
            {write && <button type="button" className="btn-ghost !min-h-0 !px-1.5 !py-2 lg:order-last" title={tx('Take this row out')} aria-label={tx('Take this row out')} onClick={() => drop(i)}><X size={14} aria-hidden /></button>}
            <input className={`${box} col-span-3 lg:col-span-1`} list="plan-works" value={r.work} maxLength={200} disabled={dis} aria-label={tx('Work')} placeholder={tx('Work: from the schedule, or your own words')} onChange={(e) => work(i, e.target.value)} />
            <input className={`${box} col-span-3 lg:col-span-1`} value={r.place} maxLength={120} disabled={dis} aria-label={tx('Place')} placeholder={tx('Place')} onChange={(e) => change(i, { place: e.target.value })} />
            <div className="col-span-3 grid grid-cols-2 gap-2 lg:col-span-2"><input className={`${box} ${HOUR}`} type="time" value={r.from} disabled={dis} aria-label={tx('Start')} onChange={(e) => change(i, { from: e.target.value })} /><input className={`${box} ${HOUR}`} type="time" value={r.to} disabled={dis} aria-label={tx('End')} onChange={(e) => change(i, { to: e.target.value })} /></div>
            <div className="col-span-3 flex min-w-0 flex-wrap items-center gap-1.5 lg:order-last lg:col-span-5 lg:col-start-3">
              {r.assets.map((id) => { const m = machine(id); return <span key={id} className="chip gap-1 !text-[12px]">{m ? `${m.name} · ${m.code}` : tx('A machine that has left the site')}{write && <button type="button" aria-label={tx('Take this machine out')} title={tx('Take this machine out')} onClick={() => change(i, { assets: r.assets.filter((a) => a !== id) })}><X size={12} aria-hidden /></button>}</span>; })}
              {write && r.assets.length < 12 && <select className={small} value="" aria-label={tx('Add a machine')} onChange={(e) => e.target.value && change(i, { assets: [...r.assets, e.target.value] })}><option value="">{tx('+ Machine')}</option>{facts.machines.filter((m) => !r.assets.includes(m.id)).map((m) => <option key={m.id} value={m.id}>{m.name} · {m.code}{m.fault ? ` · ${tx('out of order')}` : ''}</option>)}</select>}
              <select className={`${small} ${r.permit ? '' : 'text-muted'}`} value={r.permit} disabled={dis} aria-label={tx('Permit needed')} onChange={(e) => change(i, { permit: e.target.value })}><option value="">{tx('No permit needed')}</option>{Object.entries(PERMIT_TYPE).map(([v, l]) => <option key={v} value={v}>{tx('Permit: {p}', { p: l })}</option>)}</select>
              {mine.map((c) => <span key={c.key} className={`inline-flex items-start gap-1 text-[12px] ${c.bad ? 'text-danger' : 'text-warn'}`}>{c.bad ? <OctagonX size={13} className="mt-0.5 shrink-0" aria-hidden /> : <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden />}{c.short ?? c.text}</span>)}
            </div>
          </li>); })}</ul>
        {write && <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
          <button type="button" className="btn-ghost" onClick={() => { setTouched(true); setOwn(new Set([...own, rows.length])); setRows([...rows, { crew: '', people: 0, work: '', place: '', activity: null, from: '', to: '', permit: '', assets: [] }]); }}><Plus size={14} aria-hidden /> {tx('Add a row')}</button>
          <span className="text-[12px] text-muted">{tx('A crew that works in two places gets two rows.')}</span>
        </div>}
        <div className="border-t border-border px-4 py-3"><label className="block text-[13px]"><span className="mb-1 block text-muted">{tx('Note for everybody')}</span><textarea name="note" rows={2} maxLength={1000} className="input" value={note} disabled={dis} onChange={(e) => { setTouched(true); setNote(e.target.value); }} /></label></div>
      </Section>
      <div className="space-y-4">
        {write && <Section title={tx('Save and share')}>
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-2"><button className="btn-gold"><Save size={14} aria-hidden /> {tx('Save')}</button><button name="send" value="1" className="btn-ghost"><Send size={14} aria-hidden /> {tx('Save and mark as shared')}</button></div>
            <CopyText text={planText(rows, facts, head, note)} label={tx('Copy the text for all crews')} />
            <p className="text-[12px] text-muted">{touched ? tx('Not saved yet.') : sent ? tx('A change after sharing takes the mark back: the crews then have to hear it again.') : bad ? tx('{n} things will not work as written.', { n: bad }) : tx('Paste the text into the message to your crew leaders.')}</p>
          </div>
        </Section>}
        <Section title={tx('What does not fit')} n={all.length} pad={false}>
          {all.length ? <ul className="divide-y divide-border/60">{all.map((c: Clash) => <li key={c.key} className="flex items-start gap-2 px-4 py-2 text-[13px]">{c.bad ? <OctagonX size={15} className="mt-0.5 shrink-0 text-danger" aria-label={tx('Will not work')} /> : <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" aria-label={tx('Look at it')} />}<span className="min-w-0">{c.href ? <Link href={c.href} className="hover:text-gold">{c.text}</Link> : c.text}</span></li>)}</ul>
            : <p className="flex items-center gap-2 px-4 py-3 text-[13px]"><CircleCheck size={15} className="text-ok" aria-hidden />{tx('Machines, crews, permits and places fit together.')}</p>}
        </Section>
        {!write && <Pill tone="muted">{tx('You can read this plan, not change it.')}</Pill>}
        {children}
      </div>
    </form>
  );
}
