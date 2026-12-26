import type { ReactNode } from 'react';
import { CircleCheck, Info, OctagonAlert, TriangleAlert } from 'lucide-react';
import { todayIst } from '@/lib/day';
import { factsOf, leftOf, money, signalsOf, whole, type Budget, type Quote, type Signal } from '@/lib/decisions';
import { TECH_RESULT } from '@/lib/grids';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { Pill } from './ui';

// What somebody has to know to decide on an order or a requisition. The approvals page shows all of it; the page of the record
// itself shows the same sentences, budget and quotes while the record is still open.

/** Each line is a sentence with a sign in front, the worst first: never a colour alone. */
export function Signals({ list, wide }: { list: Signal[]; wide?: boolean }) {
  const sign = (t: Signal['tone']) => (t === 'danger' ? { I: OctagonAlert, c: 'text-danger', l: tx('Problem') } : t === 'warn' ? { I: TriangleAlert, c: 'text-warn', l: tx('Look at this') } : t === 'ok' ? { I: CircleCheck, c: 'text-ok', l: tx('In order') } : { I: Info, c: 'text-muted', l: tx('Note') });
  return (
    <ul className={`grid gap-x-8 gap-y-2.5 ${wide ? '2xl:grid-cols-2' : ''}`}>
      {list.map((s) => {
        const { I, c, l } = sign(s.tone);
        return <li key={s.text} className="flex items-start gap-2.5 text-[13.5px] leading-snug"><I size={17} role="img" aria-label={l} className={`mt-px shrink-0 ${c}`} /><span className={s.tone === 'muted' ? 'text-muted' : ''}>{s.text}</span></li>;
      })}
    </ul>
  );
}

const Swatch = ({ cls, children }: { cls: string; children: ReactNode }) => <li className="flex items-center gap-1.5"><span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-[3px] ${cls}`} />{children}</li>;

/** One bar per kind of work: what is used, this record, what else is in approval; the empty end is what is left. */
export function BudgetBars({ list, what }: { list: Budget[]; what: string }) {
  const rows = [...list].sort((a, b) => Number(leftOf(a).left >= 0) - Number(leftOf(b).left >= 0)), shown = rows.slice(0, 5);
  return (
    <ul className="space-y-4">
      {shown.map((b) => {
        const { left } = leftOf(b), full = Math.max(b.budget, b.used + b.this + b.waiting, 1), w = (v: number) => ({ width: `${(Math.max(0, v) / full) * 100}%` });
        const mine = left < 0 ? 'bg-danger' : 'bg-gold', a = (v: number) => whole(v, '').trim();
        return (
          <li key={b.code}>
            <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-[13px]"><span className="min-w-0 font-medium">{b.name ?? b.code}</span><span className="tabular-nums text-muted">{tx('Budget {a}', { a: whole(b.budget, b.currency) })}</span></p>
            <div aria-hidden className="track mt-1.5 flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
              {b.used > 0 && <span className="bg-muted/70" style={w(b.used)} />}<span className={`${mine} min-w-[4px]`} style={w(b.this)} />{b.waiting > 0 && <span className="bg-gold/40" style={w(b.waiting)} />}
            </div>
            <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] tabular-nums text-muted">
              <Swatch cls="bg-muted/70">{tx('Used {a}', { a: a(b.used) })}</Swatch><Swatch cls={mine}>{what} {a(b.this)}</Swatch>
              {b.waiting > 0 && <Swatch cls="bg-gold/40">{tx('Others in approval {a}', { a: a(b.waiting) })}</Swatch>}
              <li className={left < 0 ? 'font-semibold text-danger' : ''}>{left < 0 ? tx('Over by {a}', { a: a(-left) }) : tx('Left afterwards {a}', { a: a(left) })}</li>
            </ul>
          </li>);
      })}
      {rows.length > shown.length && <li className="text-[12px] text-muted">{tx('and {n} more kinds of work', { n: rows.length - shown.length })}</li>}
    </ul>
  );
}

/** Quotes from the lowest up; those that are out of the race stay visible, in grey. */
export function QuoteList({ list }: { list: Quote[] }) {
  const mixed = new Set(list.map((q) => q.currency)).size > 1;
  return (
    <ul className="divide-y divide-border/70 text-[13px]">
      {list.map((q, i) => (
        <li key={q.vendor + i} className={`py-2 first:pt-0 last:pb-0 ${q.out ? 'text-muted' : ''}`}>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className={`min-w-0 flex-1 basis-32 ${q.chosen ? 'font-semibold' : ''}`}>{q.vendor}</span>{q.chosen && <Pill tone="gold" dot={false}>{tx('chosen')}</Pill>}<span className="tabular-nums">{q.total === null ? '—' : money(q.total, q.currency)}</span></p>
          <p className="text-[12px] text-muted">{[mixed && q.currency !== 'TRY' && q.try !== null && whole(q.try, 'TRY'), q.lead_days && tx('delivery in {n} days', { n: q.lead_days }), q.out ? tx('out of the race') : null, q.tech && q.tech !== 'pending' && TECH_RESULT.find(([k]) => k === q.tech)?.[1]].filter(Boolean).join(' · ')}</p>
        </li>))}
    </ul>
  );
}

/** On the page of an order or requisition that is not decided yet: the person who sends it sees what the approver will see. */
export default async function DecisionFacts({ kind, id }: { kind: 'po' | 'mr'; id: string }) {
  const { supabase } = await requireActive();
  const f = await factsOf(supabase, kind, id);
  if (!f) return null;
  const list = signalsOf(f, todayIst());
  if (!list.length) return null;
  return (
    <div className="pressed mt-3 space-y-4 rounded-xl p-3.5">
      <Signals list={list} />
      {!!f.budget?.length && <BudgetBars list={f.budget} what={kind === 'po' ? tx('This order') : tx('This requisition')} />}
      {f.quotes.length > 0 && <QuoteList list={f.quotes} />}
    </div>
  );
}
