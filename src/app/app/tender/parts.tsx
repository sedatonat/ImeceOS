import Link from 'next/link';
import { Footprints, Gavel, HelpCircle, Hourglass, Stamp } from 'lucide-react';
import DateField from '@/components/DateField';
import { Field, Select } from '@/components/ui';
import { fmtDay, fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { KIND_NAME, STAGE_NAME, WORK_NAME, type Mark, type Tender } from '@/lib/tender';
import { tx } from '@/lib/tx';
import { PeopleSelect } from '../contracts/parts';
import { saveTender } from './actions';

export const MARK_ICON: Record<Mark['k'], any> = { visit: Footprints, questions: HelpCircle, bid: Stamp, opening: Gavel, validity: Hourglass };
export const money = (v: number | null | undefined, cur?: string) => (v === null || v === undefined ? '—' : `${fmtNum(v, 0)}${cur ? ` ${cur}` : ''}`);
/** Large sums in words that fit a card: 2.400 M TRY. */
export const short = (v: number | null | undefined, cur: string) => (v === null || v === undefined ? '—' : (Math.abs(v) >= 1e6 ? `${fmtNum(v / 1e6, Math.abs(v) < 1e7 ? 1 : 0)} M ${cur}` : `${fmtNum(v, 0)} ${cur}`).trimEnd());
export const CURRENCIES = ['TRY', 'EUR', 'USD', 'GBP'];

/** What the tender is, for whom, and its dates. The same form opens a new one and corrects an old one. */
export function TenderForm({ t, people }: { t: Partial<Tender>; people: { id: string; name: string }[] }) {
  const date = (name: keyof Tender, label: string, hint?: string) => <Field label={label} hint={hint}><DateField name={name} defaultValue={(t[name] as string | null) ?? ''} /></Field>;
  return (
    <form action={saveTender} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {t.id && <input type="hidden" name="id" value={t.id} />}
      <Field label={tx('Job name')} wide required><input name="title" required maxLength={200} defaultValue={t.title} className="input" /></Field>
      <Field label={tx('Client')} required><input name="client" required maxLength={160} defaultValue={t.client} className="input" /></Field>
      <Field label={tx('In charge of the bid')}><PeopleSelect name="lead_id" list={people} value={t.lead_id} /></Field>
      <Field label={tx('How it came')}><Select name="kind" defaultValue={t.kind ?? 'public'} className="input">{Object.entries(KIND_NAME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      <Field label={tx('Kind of work')}><select name="work_type" defaultValue={t.work_type ?? 'building'} className="input">{Object.entries(WORK_NAME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      {date('due_date', tx('Bid day'))}
      {date('docs_on', tx('Documents came on'))}
      {date('visit_on', tx('Site visit'))}
      {date('questions_by', tx('Last day for questions'))}
      <details className="sm:col-span-2" open={!!t.id}><summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{tx('More details')}</summary>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {date('opens_on', tx('Opening of the bids'))}
          {date('valid_until', tx('Our offer is valid until'))}
          {date('starts_on', tx('Work would start on'))}
          <Field label={tx('Length of the job (days)')}><input name="duration_days" inputMode="numeric" defaultValue={numberInput(t.duration_days)} className="input" /></Field>
          <Field label={tx('Expected amount')}><input name="amount" inputMode="decimal" defaultValue={numberInput(t.amount)} className="input" /></Field>
          <Field label={tx('Currency')}><Select name="currency" defaultValue={t.currency ?? 'TRY'} className="input">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label={tx('Bid bond')}><input name="bond_amount" inputMode="decimal" defaultValue={numberInput(t.bond_amount)} className="input" /></Field>
          <Field label={tx('Chance of winning (%)')}><input name="probability" inputMode="numeric" defaultValue={numberInput(t.probability ?? 30)} className="input" /></Field>
          <Field label={tx('Country')} hint={tx('Two letters: TR, DE, IQ')}><input name="country" maxLength={2} pattern="[A-Za-z]{2}" defaultValue={t.country ?? ''} className="input uppercase" /></Field>
          <Field label={tx('City or place')}><input name="place" maxLength={160} defaultValue={t.place ?? ''} className="input" /></Field>
          <Field label={tx('Contact person')} wide><input name="contact" maxLength={160} defaultValue={t.contact ?? ''} className="input" /></Field>
          <Field label={tx('Note')} wide><textarea name="note" rows={3} defaultValue={t.note ?? ''} className="input" /></Field>
        </div></details>
      <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
    </form>
  );
}

/** Share of the file that is ready, with the count in words. */
export function Ready({ t }: { t: Pick<Tender, 'tasks' | 'tasks_done'> }) {
  if (!t.tasks) return <span className="text-[11px] text-muted">{tx('No list yet')}</span>;
  const p = Math.round((t.tasks_done / t.tasks) * 100);
  return <span className="block"><span className="flex justify-between text-[11px] text-muted"><span>{tx('{a} of {b} ready', { a: t.tasks_done, b: t.tasks })}</span><span className="tabular-nums">{tx('{n}%', { n: p })}</span></span><span className="track mt-1 block h-1.5 overflow-hidden rounded-full"><span className={`block h-full rounded-full ${p === 100 ? 'bg-ok' : 'bg-gold'}`} style={{ width: `${p}%` }} /></span></span>;
}
/** The dates of one tender on a line of `span` days. */
export function MarkLine({ marks, today, span, at, lines }: { marks: (Mark & { left: number })[]; today: string; span: number; at: string; lines: number[] }) {
  return (
    <span className="relative block h-9 rounded-md bg-surface-2/70">
      {lines.map((x) => <span key={x} aria-hidden className="absolute inset-y-0 w-px bg-border" style={{ left: `${x}%` }} />)}
      {marks.filter((m) => m.left >= 0 && m.left <= span && !(m.k === 'opening' && marks.some((x) => x.k === 'bid' && x.on === m.on))).map((m) => {
        const Icon = MARK_ICON[m.k], bid = m.k === 'bid';
        return <Link key={m.k} href={at} title={`${fmtDay(m.on)} · ${m.label}`} className={`absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-surface shadow transition hover:scale-110 ${bid ? `h-7 w-7 ${m.left <= 7 ? 'bg-danger text-white' : 'bg-gold text-on-gold'}` : `h-6 w-6 ${m.left <= 7 ? 'bg-warn text-white' : 'bg-surface text-muted'}`}`} style={{ left: `${Math.min(98, Math.max(2, (m.left / span) * 100))}%` }}><Icon size={bid ? 14 : 12} aria-label={m.label} /></Link>;
      })}
    </span>
  );
}
export const stageLabel = (t: Tender) => STAGE_NAME[t.stage];
