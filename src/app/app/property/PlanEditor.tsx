'use client';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import AmountInput from '@/components/AmountInput';
import DateField from '@/components/DateField';
import { fmtDay, fmtMoney } from '@/lib/format';
import { DUE_KIND, makePlan, monthsLater, monthsUntil, type DueKind, type PlanRow } from '@/lib/property';
import { tx } from '@/lib/tx';

const KINDS: DueKind[] = ['down', 'instalment', 'interim', 'loan', 'delivery', 'other'];

/** The payments of a sale. Four usual plans at a press; every line can be changed, and the sum always shows what is missing. */
export default function PlanEditor({ price, signed, hand, start }: { price: number; signed: string; hand: string | null; start?: PlanRow[] }) {
  const until = hand && hand > signed ? monthsUntil(signed, hand) : 0;
  const ready: [string, string, PlanRow[]][] = [
    ['cash', tx('All at once'), makePlan({ price, signed, down: 100, months: 0, loan: 0, delivery: 0, deliveryOn: hand })],
    ['loan', tx('Down payment and bank loan'), makePlan({ price, signed, down: 30, months: 0, loan: 70, delivery: 0, deliveryOn: hand })],
    ['year', tx('Down payment and 12 months'), makePlan({ price, signed, down: 40, months: 12, loan: 0, delivery: 0, deliveryOn: hand })],
    ...(until > 1 ? [['keys', tx('Monthly until the keys'), makePlan({ price, signed, down: 30, months: Math.min(36, until), loan: 0, delivery: 10, deliveryOn: hand })] as [string, string, PlanRow[]]] : []),
  ];
  const [own, setOwn] = useState<PlanRow[] | null>(start ?? null), [pick, setPick] = useState(start ? '' : 'year');
  const rows = own ?? ready.find((r) => r[0] === pick)?.[2] ?? [], left = Math.round((price - rows.reduce((a, r) => a + (r.amount || 0), 0)) * 100) / 100;
  const set = (next: PlanRow[]) => { setOwn(next); setPick(''); };
  const change = (i: number, o: Partial<PlanRow>) => set(rows.map((r, k) => (k === i ? { ...r, ...o } : r)));
  return (
    <div className="space-y-3">
      <input type="hidden" name="plan" value={JSON.stringify(rows)} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={tx('Usual plans')}>{ready.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={pick === k} onClick={() => { setPick(k); setOwn(null); }} className={`min-h-[44px] rounded-lg border px-2 py-1.5 text-[12px] leading-tight ${pick === k ? 'border-gold bg-gold/10 font-semibold' : 'border-border bg-surface text-muted hover:text-ink'}`}>{l}</button>))}</div>
      <ul className="max-h-[340px] divide-y divide-border/60 overflow-y-auto rounded-xl border border-border">{rows.map((r, i) => (
        <li key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_32px] items-center gap-2 px-2 py-1.5 sm:grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)_32px]">
          <select aria-label={tx('Kind of payment')} value={r.kind} onChange={(e) => change(i, { kind: e.target.value as DueKind })} className="input col-span-3 sm:col-span-1">{KINDS.map((k) => <option key={k} value={k}>{DUE_KIND[k]}</option>)}</select>
          <DateField aria-label={tx('Due on')} value={r.due_on ?? ''} onChange={(e) => change(i, { due_on: e.target.value })} />
          <AmountInput aria-label={tx('Amount')} className="text-end" value={r.amount} onChange={(v) => change(i, { amount: v ?? 0 })} />
          <button type="button" aria-label={tx('Remove the payment of {d}', { d: fmtDay(r.due_on) })} onClick={() => set(rows.filter((_, k) => k !== i))} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-danger"><X size={15} /></button>
        </li>))}</ul>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => set([...rows, { kind: 'instalment', due_on: monthsLater(rows.at(-1)?.due_on || signed, 1), amount: Math.max(0, left) }])} className="btn-ghost inline-flex items-center gap-1.5"><Plus size={14} />{tx('Add a payment')}</button>
        <p aria-live="polite" className={`text-[13px] tabular-nums ${Math.abs(left) > 0.5 ? 'text-danger' : 'text-muted'}`}>{Math.abs(left) <= 0.5 ? tx('{n} payments, they add up to the price', { n: rows.length }) : left > 0 ? tx('{a} is still missing', { a: fmtMoney(left) }) : tx('{a} too much', { a: fmtMoney(-left) })}</p>
        {Math.abs(left) > 0.5 && rows.length > 0 && rows[rows.length - 1].amount + left > 0 && <button type="button" onClick={() => change(rows.length - 1, { amount: rows[rows.length - 1].amount + left })} className="text-[12px] text-gold hover:underline">{tx('Put it into the last payment')}</button>}
      </div>
    </div>);
}
