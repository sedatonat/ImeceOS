'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Bell, CalendarDays, CheckCircle2, Circle, KanbanSquare, Link2, List, Plus, Repeat, RotateCcw, Sun, Trash2, X } from 'lucide-react';
import DateField from '@/components/DateField';
import { addDays } from '@/lib/tasks';
import type { Todo, TodoList } from '@/lib/todos';
import { tx, uiLocale } from '@/lib/tx';

const REPEAT: [string, string][] = [['none', 'Does not repeat'], ['daily', 'Every day'], ['weekdays', 'On weekdays'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['yearly', 'Every year']];
/** An ISO time as a datetime-local value in the person's own time zone. */
const local = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const at9 = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(9, 0, 0, 0); return d.toISOString(); };
const when = (iso: string) => new Date(iso).toLocaleString(uiLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Right pane of My to-dos: everything about one to-do. A card shows only the person's own marks; the rest is edited on the card. */
export default function Detail({ t, today, lists, spaces, save, close, check, star, purge, toCard }: {
  t: Todo; today: string; lists: TodoList[]; spaces: { id: string; name: string }[]; save: (v: Partial<Todo>) => void; close: () => void;
  check: ReactNode; star: ReactNode; purge: () => void; toCard: (space: string) => void;
}) {
  const [title, setTitle] = useState(t.title);
  const [note, setNote] = useState(t.note ?? '');
  const [step, setStep] = useState('');
  const [space, setSpace] = useState('');
  const [sure, setSure] = useState(false);
  const quick = (l: string, on: () => void) => <button key={l} type="button" onClick={on} className="rounded-md border border-border px-2 py-0.5 text-[11px] text-muted hover:text-ink">{l}</button>;
  const line = (Icon: typeof Sun, body: ReactNode, on = false) => <div className="flex items-start gap-3 py-2"><Icon size={16} className={`mt-1.5 shrink-0 ${on ? 'text-gold' : 'text-muted'}`} /><div className="min-w-0 flex-1 space-y-1.5">{body}</div></div>;
  const myDay = t.my_day === today;

  return (
    <aside className="card h-fit !p-4 lg:col-span-2 xl:col-span-1" aria-label={tx('To-do details')}>
      <div className="flex items-start gap-2.5">
        {!t.deleted_at && <span className="mt-1">{check}</span>}
        {t.card || t.deleted_at ? <p className="min-w-0 flex-1 text-[16px] font-semibold">{t.title}</p>
          : <textarea value={title} rows={Math.min(5, Math.ceil(title.length / 30) || 1)} maxLength={500} aria-label={tx('To-do')} onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
            onBlur={() => { const v = title.trim(); if (!v) setTitle(t.title); else if (v !== t.title) save({ title: v }); }} className="min-w-0 flex-1 resize-none bg-transparent text-[16px] font-semibold outline-none" />}
        {!t.deleted_at && <span className="mt-1">{star}</span>}
        <button type="button" onClick={close} aria-label={tx('Close')} className="mt-1 text-muted hover:text-ink"><X size={16} /></button>
      </div>

      {t.deleted_at ? (
        <div className="mt-4 space-y-2">
          {t.note && <p className="whitespace-pre-wrap text-[13px] text-muted">{t.note}</p>}
          <button type="button" onClick={() => save({ deleted_at: null })} className="btn-gold w-full"><RotateCcw size={14} />{tx('Put back')}</button>
          <button type="button" onClick={() => (sure ? purge() : setSure(true))} className="btn-ghost w-full text-danger"><Trash2 size={14} />{sure ? tx('Delete for good? This cannot be undone.') : tx('Delete for good')}</button>
        </div>
      ) : <>
        {t.card && <Link href={`/app/tasks/i/${t.card.key}`} className="btn-ghost mt-3 w-full"><KanbanSquare size={14} />{t.card.key} · {t.card.status}</Link>}
        {t.source_link && <Link href={t.source_link} className="mt-3 inline-flex items-center gap-1.5 text-[13px] text-gold"><Link2 size={14} />{tx('Go to where it was added')}</Link>}

        {!t.card && <div className="mt-3 border-b border-border pb-3">
          {t.steps.map((s, i) => (
            <div key={i} className="flex items-center gap-2.5 py-1 text-[13px]">
              <button type="button" onClick={() => save({ steps: t.steps.map((x, n) => (n === i ? { ...x, d: !x.d } : x)) })} aria-label={s.d ? tx('Reopen') : tx('Mark as finished')} className={s.d ? 'text-ok' : 'text-muted'}>{s.d ? <CheckCircle2 size={15} /> : <Circle size={15} />}</button>
              <span className={`min-w-0 flex-1 ${s.d ? 'text-muted line-through' : ''}`}>{s.t}</span>
              <button type="button" onClick={() => save({ steps: t.steps.filter((_, n) => n !== i) })} aria-label={tx('Remove the step')} className="text-muted hover:text-danger"><X size={13} /></button>
            </div>))}
          <form onSubmit={(e) => { e.preventDefault(); const v = step.trim(); if (v) { save({ steps: [...t.steps, { t: v, d: false }] }); setStep(''); } }} className="flex items-center gap-2.5 py-1">
            <Plus size={15} className="text-gold" /><input value={step} onChange={(e) => setStep(e.target.value)} placeholder={tx('Add a step')} aria-label={tx('Add a step')} className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted" />
          </form>
        </div>}

        <div className="divide-y divide-border/60">
          {line(Sun, <button type="button" onClick={() => save({ my_day: myDay ? null : today })} aria-pressed={myDay} className={`py-1 text-[13px] ${myDay ? 'text-gold' : ''}`}>{myDay ? tx('Take out of My Day') : tx('Add to My Day')}</button>, myDay)}
          {line(List, <select value={t.list_id ?? ''} onChange={(e) => save({ list_id: e.target.value || null })} aria-label={tx('List')} className="input !py-1 text-[13px]"><option value="">{tx('No list')}</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>, !!t.list_id)}
          {!t.card && <>
            {line(CalendarDays, <>
              <DateField value={t.due_date ?? ''} onChange={(e) => { const v = e.target.value; if (v && v !== t.due_date) save({ due_date: v }); }} aria-label={tx('Due')} className="input !py-1 text-[13px]" />
              <div className="flex flex-wrap gap-1">{quick(tx('Today'), () => save({ due_date: today }))}{quick(tx('Tomorrow'), () => save({ due_date: addDays(today, 1) }))}{quick(tx('Next week'), () => save({ due_date: addDays(today, 7) }))}{t.due_date && t.repeat === 'none' && quick(tx('Remove the date'), () => save({ due_date: null }))}</div>
            </>, !!t.due_date)}
            {line(Bell, <>
              <input type="datetime-local" key={t.remind_at ?? ''} defaultValue={t.remind_at ? local(t.remind_at) : ''} onBlur={(e) => { const v = e.target.value; if (v && (!t.remind_at || v !== local(t.remind_at))) save({ remind_at: new Date(v).toISOString() }); }} aria-label={tx('Reminder')} className="input !py-1 text-[13px]" />
              <div className="flex flex-wrap gap-1">{quick(tx('In 3 hours'), () => save({ remind_at: new Date(Date.now() + 108e5).toISOString() }))}{quick(tx('Tomorrow 09:00'), () => save({ remind_at: at9(1) }))}{quick(tx('In a week 09:00'), () => save({ remind_at: at9(7) }))}{t.remind_at && quick(tx('Remove the reminder'), () => save({ remind_at: null }))}</div>
            </>, !!t.remind_at)}
            {line(Repeat, <select value={t.repeat} onChange={(e) => save({ repeat: e.target.value })} aria-label={tx('Recurrence')} className="input !py-1 text-[13px]">{REPEAT.map(([k, l]) => <option key={k} value={k}>{tx(l)}</option>)}</select>, t.repeat !== 'none')}
          </>}
        </div>

        {t.card ? t.note && <p className="mt-3 whitespace-pre-wrap text-[13px] text-muted">{t.note}</p> : <>
          <label className="mt-3 block"><span className="label">{tx('Note')}</span><textarea value={note} rows={4} onChange={(e) => setNote(e.target.value)} onBlur={() => { if (note !== (t.note ?? '')) save({ note: note || null }); }} className="input text-[13px]" /></label>
          {spaces.length > 0 && t.status !== 'done' && (
            <div className="mt-4 border-t border-border pt-3">
              <p className="label">{tx('Turn into a card')}</p>
              <div className="flex gap-2"><select value={space} onChange={(e) => setSpace(e.target.value)} aria-label={tx('Space')} className="input min-w-0 flex-1 !py-1 text-[13px]"><option value="">{tx('Choose a space')}</option>{spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                <button type="button" disabled={!space} onClick={() => toCard(space)} className="btn-ghost !py-1 text-[13px]">{tx('Turn')}</button></div>
            </div>)}
          <p className="mt-4 text-[11px] text-muted">{tx('Added {d}', { d: when(t.created_at) })}{t.done_at && <> · {tx('Finished {d}', { d: when(t.done_at) })}</>}</p>
          <button type="button" onClick={() => { save({ deleted_at: new Date().toISOString() }); close(); }} className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-danger"><Trash2 size={14} />{tx('Delete the to-do')}</button>
        </>}
      </>}
    </aside>
  );
}
