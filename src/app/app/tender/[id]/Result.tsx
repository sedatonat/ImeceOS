'use client';
import { amountInput } from '@/lib/format';
import { useState } from 'react';
import DateField from '@/components/DateField';
import { Field } from '@/components/ui';
import { REASON } from '@/lib/tender';
import { tx } from '@/lib/tx';
import { setResult } from '../actions';
import { numberInput } from '@/lib/number';

type Known = { id: string; currency: string; stage: 'won' | 'lost' | null; on: string; bidders: number | null; rank: number | null; reason: string | null; said: string | null; winner: string | null; price: string; lesson: string | null };

/** What came out of the bid. The questions about losing are asked only when we lost. */
export default function Result({ narrow, ...t }: Known & { narrow?: boolean }) {
  const [stage, setStage] = useState(t.stage);
  const wide = narrow ? '' : 'sm:col-span-2';
  return (
    <form action={setResult} className={`mt-3 grid grid-cols-1 gap-3 ${narrow ? '' : 'sm:grid-cols-2'}`}>
      <input type="hidden" name="id" value={t.id} />
      <fieldset className={`grid grid-cols-2 gap-2 ${wide}`}><legend className="sr-only">{tx('Result')}</legend>
        {([['won', tx('We won')], ['lost', tx('We lost')]] as const).map(([k, l]) => (
          <label key={k} className={`flex h-10 cursor-pointer items-center justify-center rounded-md border text-[13px] transition ${stage === k ? (k === 'won' ? 'border-ok bg-ok/25 font-semibold' : 'border-danger bg-danger/25 font-semibold') : 'border-border hover:border-gold'}`}>
            <input type="radio" name="stage" value={k} required checked={stage === k} onChange={() => setStage(k)} className="sr-only" />{l}</label>))}
      </fieldset>
      {stage && <>
        <Field label={tx('Day of the result')}><DateField name="result_on" defaultValue={t.on} /></Field>
        <Field label={tx('Number of bidders')}><input name="bidders" inputMode="numeric" defaultValue={numberInput(t.bidders)} className="input" /></Field>
        {stage === 'lost' && <>
          <Field label={tx('Our place in price')}><input name="our_rank" inputMode="numeric" defaultValue={numberInput(t.rank)} className="input" /></Field>
          <Field label={tx('Why we lost')}><select name="reason" defaultValue={t.reason ?? 'price'} className="input">{Object.entries(REASON).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label={tx('In one sentence')} required wide={!narrow}><input name="lost_reason" required maxLength={300} defaultValue={t.said ?? ''} className="input" /></Field>
          <Field label={tx('Winner')}><input name="winner" maxLength={160} defaultValue={t.winner ?? ''} className="input" /></Field>
          <Field label={tx('Their price ({c})', { c: t.currency })}><input name="winner_amount" inputMode="decimal" defaultValue={amountInput(t.price, 6)} className="input" /></Field>
        </>}
        <Field label={tx('What we learned')} wide={!narrow}><textarea name="lesson" rows={3} maxLength={2000} defaultValue={t.lesson ?? ''} className="input" /></Field>
        <button className={`btn-gold ${wide}`}>{tx('Save')}</button>
      </>}
    </form>
  );
}
