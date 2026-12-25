'use client';
import { useState } from 'react';
import AmountInput from '@/components/AmountInput';
import DateField from '@/components/DateField';
import { Field } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { fmtDay, fmtNum } from '@/lib/format';
import { capFor, fiveYears, monthsLater, raisePct, type Deal, type Rate } from '@/lib/property';
import { tx } from '@/lib/tx';
import { raiseRent } from './actions';
import { numberInput } from '@/lib/number';

/** The new rent against the legal limit of its month. */
export default function RaiseForm({ deal, next, rates, country, back }: { deal: Pick<Deal, 'id' | 'amount' | 'currency' | 'start_on' | 'end_on' | 'raise_by' | 'raise_pct'>; next: string; rates: Rate[]; country: string; back: string }) {
  const [from, setFrom] = useState(next), cap = capFor(rates, country, from || next), want = deal.raise_by === 'fixed' && deal.raise_pct !== null ? Number(deal.raise_pct) : cap?.pct ?? 0;
  const offer = Math.floor(deal.amount * (1 + Math.min(want, cap?.pct ?? want) / 100)), [typed, setTyped] = useState<number | null | undefined>();
  const rent = typed === undefined ? offer : typed ?? 0, pct = raisePct(deal.amount, rent), over = !!cap && pct > cap.pct + 0.05, five = fiveYears(deal, from || next);
  return (
    <form action={raiseRent} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={deal.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="amount" value={numberInput(rent || '')} />
      <Field label={tx('New rent from')} required><DateField name="from_on" required value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
      <Field label={tx('New rent a month ({c})', { c: deal.currency })} required hint={tx('Now {a}', { a: fmtNum(deal.amount, 0) })}><AmountInput required value={typed === undefined ? offer : typed} onChange={setTyped} /></Field>
      <p className={`text-[13px] sm:col-span-2 ${over ? 'text-danger' : 'text-muted'}`} aria-live="polite">
        {rent > 0 && `${tx('That is {p}% more.', { p: fmtNum(pct, 2) })} `}{cap ? (cap.exact ? tx('The law allows {p}% in this month.', { p: fmtNum(cap.pct, 2) }) : tx('The limit of that month is not published yet; the last one is {p}% ({m}).', { p: fmtNum(cap.pct, 2), m: fmtDay(cap.month).slice(3) })) : tx('No legal limit is entered for this country.')}
        {five && ` ${tx('The lease is older than five years: a market rent can be agreed.')}`}
      </p>
      <Field label={tx('The lease runs until')}><DateField name="until_on" key={from} defaultValue={deal.end_on && deal.end_on > monthsLater(from || next, 11) ? deal.end_on : addDays(monthsLater(from || next, 12), -1)} /></Field>
      <Field label={over ? tx('Why more than the limit') : tx('Note')} required={over}><input name="note" maxLength={500} required={over} minLength={over ? 5 : undefined} className="input" /></Field>
      <button className="btn-gold sm:col-span-2">{tx('Save the new rent')}</button>
    </form>);
}
