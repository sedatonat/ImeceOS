'use client';
import { useState } from 'react';
import DateField from '@/components/DateField';
import { Field } from '@/components/ui';
import { workingDays, type Holiday } from '@/lib/holidays';
import { LEAVE_KIND } from '@/lib/leave';
import { tx, uiLocale } from '@/lib/tx';

type Person = { id: string; name: string; remaining: number | null };

/** Leave request: the number of days is not typed, it is previewed; the database does the actual calculation. */
export default function LeaveForm({ action, people, mine, holidays, saturdayWorkday }: {
  action: (f: FormData) => Promise<void>; people: Person[]; mine?: string; holidays: Holiday[]; saturdayWorkday: boolean;
}) {
  const [who, setWho] = useState(mine ?? people[0]?.id ?? '');
  const [kind, setKind] = useState('annual');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const days = workingDays(start, end || start, holidays, saturdayWorkday);
  const left = people.find((p) => p.id === who)?.remaining ?? null;
  const fmt = (n: number) => n.toLocaleString(uiLocale(), { maximumFractionDigits: 1 });
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end" data-reset>
      <Field label={tx('Employee')}>
        <select name="employee_id" className="input" value={who} onChange={(e) => setWho(e.target.value)}>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      <Field label={tx('Type')}><select name="kind" className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{Object.entries(LEAVE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label={tx('Start')} required><DateField name="start_date" required value={start} onChange={(e) => setStart(e.target.value)} /></Field>
      <Field label={tx('End')} required><DateField name="end_date" required value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      <Field label={tx('Note')} wide><input name="note" className="input" placeholder={tx('e.g. travel leave, wedding (optional)')} /></Field>
      <div className="text-[13px] sm:col-span-2 lg:col-span-1">
        <p><span className="text-muted">{tx('Working days:')} </span><b className="num">{start ? fmt(days) : '—'}</b></p>
        {kind === 'annual' && left !== null && (
          <p className={left - days < 0 ? 'text-danger' : 'text-muted'}>{tx('Annual leave left:')} <span className="num">{fmt(left)}</span> {tx('days{a}', { a: start ? tx(' · then {a}', { a: fmt(left - days) }) : '' })}</p>)}
      </div>
      <button className="btn-gold" disabled={!!start && days <= 0}>{tx('Submit')}</button>
      <p className="text-[11px] text-muted sm:col-span-2 lg:col-span-4">{tx('Sundays, {a}public holidays are not counted; the eve of a holiday counts as half a day. The system calculates the number of days.', { a: saturdayWorkday ? '' : 'Cumartesi, ' })}</p>
    </form>
  );
}
