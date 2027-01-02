'use client';
import { amountInput } from '@/lib/format';
import { useState } from 'react';
import { Field, MoreFields } from '@/components/ui';
import { FORMS, PRESETS, type Form, type Terms } from '@/lib/claims';
import { numberInput } from '@/lib/number';
import { tx } from '@/lib/tx';

type Init = Partial<Terms> & { form?: Form; delay_rate_pct?: number | null; delay_cap_pct?: number | null; defects_months?: number | null; late_pct?: number | null; stop_days?: number | null; law?: string | null; forum?: string | null; key_points?: string | null };
/** Time limits of one contract. Choosing the form fills in its usual limits; every number can be changed. */
export default function TermsForm({ id, init, action }: { id: string; init: Init | null; action: (f: FormData) => void }) {
  const first = init?.form ?? 'fidic2017', [form, setForm] = useState<Form>(first), [v, setV] = useState<Terms>({ ...PRESETS[first], ...(init ? { notice_days: init.notice_days!, claim_days: init.claim_days ?? null, answer_days: init.answer_days ?? null, confirm_days: init.confirm_days!, silence_days: init.silence_days ?? null, silence_means: init.silence_means ?? null, quantity_limit_pct: init.quantity_limit_pct ?? null } : {}) });
  const n = (k: keyof Terms, hint?: string, required = false) => <><input name={k} inputMode="numeric" required={required} className="input" value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value === '' ? null : (e.target.value as any) })} />{hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}</>;
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="contract_id" value={id} />
      <Field label={tx('Form of contract')} wide><select name="form" className="input" value={form} onChange={(e) => { const f = e.target.value as Form; setForm(f); setV(PRESETS[f]); }}>{(Object.keys(FORMS) as Form[]).map((k) => <option key={k} value={k}>{FORMS[k]}</option>)}</select></Field>
      <Field label={tx('Notice of a claim (days)')} required>{n('notice_days', tx('From the day we became aware'), true)}</Field>
      <Field label={tx('Detailed claim (days)')}>{n('claim_days', tx('Empty: no separate limit'))}</Field>
      <Field label={tx('Their answer (days)')}>{n('answer_days', tx('Empty: no separate limit'))}</Field>
      <Field label={tx('Verbal instruction in writing (days)')} required>{n('confirm_days', undefined, true)}</Field>
      <Field label={tx('Delay penalty per day (% of the contract)')}><input name="delay_rate_pct" inputMode="decimal" className="input" defaultValue={amountInput(init?.delay_rate_pct, 6)} /></Field>
      <Field label={tx('Highest delay penalty (%)')}><input name="delay_cap_pct" inputMode="decimal" className="input" defaultValue={amountInput(init?.delay_cap_pct, 6)} /></Field>
      <Field label={tx('Defects period (months)')}><input name="defects_months" inputMode="numeric" className="input" defaultValue={numberInput(init?.defects_months)} /></Field>
      <MoreFields what={[tx('Their silence after our letter (days)'), tx('What their silence means'), tx('Limit of extra work (%)'), tx('Interest for late payment (% a year)'), tx('Work may stop after (days)'), tx('Law'), tx('Where disputes are settled'), tx('Points to remember')].join(', ')}>
        <Field label={tx('Their silence after our letter (days)')}>{n('silence_days', tx('Empty: silence means nothing'))}</Field>
        <Field label={tx('What their silence means')}><select name="silence_means" className="input" value={v.silence_means ?? 'accepted'} disabled={!v.silence_days} onChange={(e) => setV({ ...v, silence_means: e.target.value as Terms['silence_means'] })}><option value="accepted">{tx('The instruction is confirmed')}</option><option value="withdrawn">{tx('The instruction is withdrawn')}</option></select></Field>
        <Field label={tx('Limit of extra work (%)')}>{n('quantity_limit_pct', tx('Beyond it the price opens or a new contract is needed'))}</Field>
        <Field label={tx('Interest for late payment (% a year)')}><input name="late_pct" inputMode="decimal" className="input" defaultValue={amountInput(init?.late_pct, 6)} /></Field>
        <Field label={tx('Work may stop after (days)')} hint={tx('Days after the due date of an unpaid bill')}><input name="stop_days" inputMode="numeric" className="input" defaultValue={numberInput(init?.stop_days)} /></Field>
        <Field label={tx('Law')}><input name="law" maxLength={120} className="input" defaultValue={init?.law ?? ''} /></Field>
        <Field label={tx('Where disputes are settled')}><input name="forum" maxLength={200} className="input" defaultValue={init?.forum ?? ''} /></Field>
        <Field label={tx('Points to remember')} hint={tx('One per line. The site and the buyers see these too.')} wide><textarea name="key_points" rows={6} maxLength={4000} className="input" defaultValue={init?.key_points ?? ''} /></Field>
      </MoreFields>
      <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
    </form>
  );
}
