'use client';
import { useState } from 'react';
import AmountInput from '@/components/AmountInput';
import DateField from '@/components/DateField';
import { Field } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { fmtDay, fmtNum } from '@/lib/format';
import { monthsLater, raisePct, type Settings } from '@/lib/property';
import { tx } from '@/lib/tx';
import { sell } from './actions';
import PlanEditor from './PlanEditor';
import { numberInput } from '@/lib/number';

/** Selling one unit: the buyer, the price against the list, and a payment plan that adds up. */
export default function SaleForm({ unit, list, currency, m2, today, person, phone, prepaid, hand, finish, set, decide, firms, floor }: { unit: string; list: number | null; currency: string; m2: number | null; today: string; person?: string; phone?: string; prepaid: boolean; hand: string | null; finish: string | null; set: Pick<Settings, 'max_discount' | 'withdraw_days' | 'delivery_months'>; decide: boolean; firms: { id: string; name: string }[]; floor?: { low: number; bare: number } | null }) {
  const [amount, setAmount] = useState(list ? Number(list) : null), [signed, setSigned] = useState(today), [promised, setPromised] = useState(hand ?? '');
  const price = amount ?? 0, off = list && price ? -raisePct(list, price) : 0, lowest = list ? list * (1 - set.max_discount / 100) : 0, low = !!list && price > 0 && price < lowest - 0.5;
  const latest = monthsLater(signed || today, set.delivery_months);
  return (
    <form action={sell} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="unit_id" value={unit} /><input type="hidden" name="amount" value={numberInput(price || '')} />
      <Field label={tx('Buyer')} required><input name="person" required maxLength={160} defaultValue={person} className="input" /></Field>
      <Field label={tx('Phone')}><input name="phone" type="tel" maxLength={40} defaultValue={phone} className="input" /></Field>
      <Field label={tx('E-mail')}><input name="email" type="email" maxLength={160} className="input" /></Field>
      <Field label={tx('Signed on')}><DateField name="signed_on" value={signed} onChange={(e) => setSigned(e.target.value)} /></Field>
      <Field label={tx('Price, tax included ({c})', { c: currency })} required hint={price && m2 ? tx('{a} per m²', { a: fmtNum(price / m2, 0) }) : undefined}><AmountInput required value={amount} onChange={setAmount} /></Field>
      {prepaid && <Field label={tx('Keys promised for')} required hint={finish ? tx('The site expects to finish on {d}', { d: fmtDay(finish) }) : tx('The building is not finished yet')}><DateField name="promised_on" required value={promised} onChange={(e) => setPromised(e.target.value)} /></Field>}
      {firms.length > 0 && <Field label={tx('Or a firm that works for us')} hint={tx('Its payments can be taken off its progress payments')}><select name="vendor_id" defaultValue="" className="input"><option value="">—</option>{firms.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>}
      <div className="space-y-1.5 text-[13px] sm:col-span-2">
        {!!list && price > 0 && <p className={low ? 'text-danger' : 'text-muted'}>{Math.abs(off) < 0.01 ? tx('This is the list price.') : off > 0 ? tx('{p}% below the list price of {a}.', { p: fmtNum(off, 1), a: fmtNum(list, 0) }) : tx('{p}% above the list price of {a}.', { p: fmtNum(-off, 1), a: fmtNum(list, 0) })}{low && ` ${decide ? tx('It is under the limit of {a}; your name is noted as the one who allowed it.', { a: fmtNum(lowest, 0) }) : tx('The lowest price you may sell for is {a}.', { a: fmtNum(lowest, 0) })}`}</p>}
        {floor && price > 0 && price < floor.low && <p className={price < floor.bare ? 'text-danger' : 'text-muted'}>{price < floor.bare ? tx('{a} is what this unit has to bring to cover its cost. This price is below it.', { a: fmtNum(floor.bare, 0) }) : tx('With the wanted profit the lowest price of this unit is {a}. The others would have to make up for {b}.', { a: fmtNum(floor.low, 0), b: fmtNum(floor.low - price, 0) })}</p>}
        {prepaid && promised && finish && promised < finish && <p className="text-danger">{tx('The promised day is before the site finishes by its own programme.')}</p>}
        {prepaid && promised > latest && <p className="text-danger">{tx('For a home sold before it is built the latest day is {d}.', { d: fmtDay(latest) })}</p>}
        {prepaid && set.withdraw_days > 0 && <p className="text-muted">{tx('The buyer may give up without a reason until {d}.', { d: fmtDay(addDays(signed || today, set.withdraw_days)) })}</p>}
      </div>
      <div className="border-t border-border pt-3 sm:col-span-2"><p className="mb-2 text-[13px] font-semibold">{tx('Payments')}</p><PlanEditor price={price} signed={signed || today} hand={prepaid ? promised || null : null} /></div>
      <div className="sm:col-span-2"><Field label={tx('Note')}><textarea name="note" rows={2} maxLength={1000} className="input" /></Field></div>
      <button className="btn-gold sm:col-span-2" disabled={low && !decide}>{tx('Record the sale')}</button>
    </form>);
}
