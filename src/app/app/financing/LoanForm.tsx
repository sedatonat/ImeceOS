'use client';
import { useState } from 'react';
import AmountInput from '@/components/AmountInput';
import DateField from '@/components/DateField';
import { Field, MoreFields, Select } from '@/components/ui';
import { costOf, PLAN_NAME, planOf, readDues, whole, yearlyCost, type Due, type Loan, type PlanKind } from '@/lib/financing';
import { fmtDay, fmtMoney, fmtNum, decimalInput } from '@/lib/format';
import { parseSmall } from '@/lib/number';
import { tx } from '@/lib/tx';
import { replan, saveLoan } from './actions';

const EVERY = [1, 2, 3, 6, 12];
const CURRENCIES = ['TRY', 'EUR', 'USD', 'GBP'];
type Pick = { id: string; name: string }[];

/**
 * A loan, a lease or an offer: what the bank asks is typed, what it costs is worked out while typing. The table of the bank can be pasted instead.
 * With `rest` only the part of the plan that is not paid is written anew, for example after a payment before its day.
 */
export default function LoanForm({ loan, need, banks, projects, today, rest, back }: { loan?: Loan; need?: { id: string; title: string; amount: number; currency: string; needed_on: string | null; project_id: string | null }; banks: { id: string; name: string; kind: 'bank' | 'lessor' }[]; projects: Pick; today: string; rest?: { left: number; from: string; dues: Due[] }; back?: string }) {
  const [kind, setKind] = useState<'loan' | 'lease'>(loan?.kind ?? 'loan'), [amount, setAmount] = useState<number | null>(rest ? rest.left : loan?.amount ?? need?.amount ?? null), [cur, setCur] = useState(loan?.currency ?? need?.currency ?? 'TRY');
  const [rate, setRate] = useState(loan ? decimalInput(loan.rate) : ''), [per, setPer] = useState<'month' | 'year'>(loan?.rate_per ?? 'month'), [plan, setPlan] = useState<PlanKind>(rest || loan?.plan === 'own' ? 'equal' : loan?.plan ?? 'equal'), [every, setEvery] = useState(loan?.every ?? 1);
  const [months, setMonths] = useState(String(rest ? Math.max(1, rest.dues.length * (loan?.every ?? 1)) : loan?.months ?? 24)), [grace, setGrace] = useState(String(rest ? 0 : loan?.grace ?? 0)), [tax, setTax] = useState(loan ? decimalInput(loan.tax_pct) : '5'), [fee, setFee] = useState<number | null>(rest ? 0 : loan?.fee ?? 0);
  const [start, setStart] = useState(rest ? rest.from : loan?.start_on ?? (need?.needed_on && need.needed_on > today ? need.needed_on : today)), [own, setOwn] = useState<Due[] | null>(null), [paste, setPaste] = useState(false), [skipped, setSkipped] = useState(0), [now, setNow] = useState<number | null>(null), [running, setRunning] = useState(!!loan?.money_on);
  const n = (s: string) => { const v = parseSmall(s); return v === null || Number.isNaN(v) ? 0 : v; }, early = Math.min(now ?? 0, amount ?? 0), sum = Math.round(((amount ?? 0) - early) * 100) / 100;
  const made = planOf({ amount: sum, rate: n(rate), rate_per: per, plan, every, months: Math.round(n(months)), grace: Math.round(n(grace)), tax_pct: n(tax), start_on: start });
  const dues = [...(rest && early > 0 ? [{ due_on: today, principal: early, interest: 0, tax: 0, fee: 0 }] : []), ...(own ?? made)], given = dues.reduce((a, d) => a + d.principal, 0), off = Math.round(((amount ?? 0) - given) * 100) / 100, fits = dues.length > 0 && Math.abs(off) <= 0.05;
  const parts = dues.map(whole), low = Math.min(...parts), high = Math.max(...parts), cost = costOf(dues, rest ? 0 : fee ?? 0), year = rest ? null : yearlyCost((amount ?? 0) - (fee ?? 0), start, dues), money = (v: number) => `${fmtMoney(v)} ${cur}`;
  const title = need?.title ?? loan?.title ?? '';
  return (
    <form action={rest ? replan : saveLoan} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {loan && <input type="hidden" name="id" value={loan.id} />}{need && <input type="hidden" name="need_id" value={need.id} />}{back && <input type="hidden" name="back" value={back} />}
      <input type="hidden" name="dues" value={JSON.stringify(dues)} />
      {!rest && <><input type="hidden" name="amount" value={decimalInput(amount ?? '')} /><input type="hidden" name="fee" value={decimalInput(fee ?? 0)} /><input type="hidden" name="plan" value={own ? 'own' : plan} />
        <Field label={tx('What is it')}><select name="kind" value={kind} onChange={(e) => { setKind(e.target.value as 'loan' | 'lease'); if (e.target.value === 'lease') setTax('0'); }} className="input"><option value="loan">{tx('Bank loan')}</option><option value="lease">{tx('Leasing')}</option></select></Field>
        <Field label={kind === 'lease' ? tx('Leasing company') : tx('Bank')} required><Select name="bank_id" required defaultValue={loan?.bank_id ?? ''} className="input"><option value="">{tx('Choose')}</option>{banks.filter((b) => (b.kind === 'lessor') === (kind === 'lease') || b.id === loan?.bank_id).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        <Field label={tx('Name')} required wide={!need} hint={tx('How everybody here calls it, for example “Concrete pumps 2026”')}><input name="title" required maxLength={160} defaultValue={title} className="input" /></Field>
        {!need && <Field label={tx('Project')}><Select name="project_id" defaultValue={loan?.project_id ?? ''} className="input"><option value="">{tx('Whole company')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
        {need && <input type="hidden" name="project_id" value={need.project_id ?? ''} />}
        <Field label={tx('Contract number')}><input name="number" maxLength={60} defaultValue={loan?.number ?? ''} className="input" /></Field></>}
      {!rest && <><Field label={tx('Amount')} required><span className="flex gap-2"><AmountInput required value={amount} onChange={setAmount} className="min-w-0 flex-1" /><select name="currency" aria-label={tx('Currency')} value={cur} onChange={(e) => { setCur(e.target.value); if (e.target.value !== 'TRY' && tax === '5') { setTax('0'); setPer('year'); } }} className="input !w-24">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></span></Field>
        <Field label={tx('Day the money comes')} required><DateField name="start_on" required value={start} onChange={(e) => setStart(e.target.value)} /></Field></>}
      {rest && <><p className="text-[13px] text-muted sm:col-span-2">{tx('{a} of the loan is still open. What was paid stays as it is.', { a: money(rest.left) })}</p>
        <Field label={tx('Paid today outside the plan')} hint={tx('Principal only; leave it empty when nothing is paid early')}><AmountInput value={now} onChange={setNow} /></Field><Field label={tx('Interest of the new plan runs from')}><DateField value={start} onChange={(e) => setStart(e.target.value)} /></Field></>}
      <Field label={tx('Interest rate, %')} required><span className="flex gap-2"><input name="rate" required inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className="input min-w-0 flex-1 tabular-nums" /><select name="rate_per" aria-label={tx('Rate for')} value={per} onChange={(e) => setPer(e.target.value as 'month' | 'year')} className="input !w-32"><option value="month">{tx('a month')}</option><option value="year">{tx('a year')}</option></select></span></Field>
      {!own && <><Field label={tx('How it is paid back')}><select value={plan} onChange={(e) => setPlan(e.target.value as PlanKind)} className="input">{(['equal', 'principal', 'interest', 'end'] as PlanKind[]).map((k) => <option key={k} value={k}>{PLAN_NAME[k]}</option>)}</select></Field>
        <span className="grid grid-cols-2 gap-2"><Field label={tx('Months')} required><input name="months" required inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} className="input tabular-nums" /></Field>
          <Field label={tx('A payment every')}><select name="every" value={every} disabled={plan === 'end'} onChange={(e) => setEvery(Number(e.target.value))} className="input">{EVERY.map((m) => <option key={m} value={m}>{m === 1 ? tx('month') : tx('{n} months', { n: m })}</option>)}</select></Field></span>
        {(plan === 'equal' || plan === 'principal') && <Field label={tx('Months with interest only')}><input name="grace" inputMode="numeric" value={grace} onChange={(e) => setGrace(e.target.value)} className="input tabular-nums" /></Field>}</>}
      {own && <><input type="hidden" name="months" value={Math.max(1, Math.round((Date.parse(own[own.length - 1].due_on) - Date.parse(start)) / 2629800000))} /><input type="hidden" name="every" value={1} /></>}
      {!own && plan === 'end' && <input type="hidden" name="every" value={1} />}

      <div className={`rounded-xl border p-3 text-[13px] sm:col-span-2 ${fits || !amount ? 'border-border bg-canvas' : 'border-danger/40 bg-danger/10'}`} aria-live="polite">
        {!amount ? <p className="text-muted">{tx('Enter the amount and the rate; the cost is worked out here.')}</p> : !fits ? <p className="text-danger">{off > 0 ? tx('{a} is still missing', { a: money(off) }) : tx('{a} too much', { a: money(-off) })}</p>
          : <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div><dt className="text-[12px] text-muted">{tx('{n} payments', { n: dues.length })}</dt><dd className="mt-0.5 font-semibold tabular-nums">{high - low < 1 ? money(high) : `${fmtMoney(low)} – ${money(high)}`}</dd></div>
            <div><dt className="text-[12px] text-muted">{tx('Interest, tax and fees together')}</dt><dd className="mt-0.5 font-semibold tabular-nums">{money(cost)}</dd></div>
            <div><dt className="text-[12px] text-muted">{tx('Costs a year, with everything')}</dt><dd className="mt-0.5 font-semibold tabular-nums">{year === null ? '—' : tx('{n}%', { n: fmtNum(year, 1) })}</dd></div></dl>}
        {dues.length > 0 && <details className="mt-3"><summary className="cursor-pointer text-[12px] text-gold">{own ? tx('The table of the bank') : tx('Show the payments')}</summary>
          <div className="mt-2 max-h-[280px] overflow-auto rounded-lg border border-border bg-surface"><table className="tbl w-full text-[12px]"><thead><tr><th>{tx('Day')}</th><th className="!text-end">{tx('Principal')}</th><th className="!text-end">{tx('Interest')}</th><th className="!text-end">{tx('Tax')}</th><th className="!text-end">{tx('Total')}</th></tr></thead>
            <tbody>{dues.map((d, i) => <tr key={i}><td className="tabular-nums">{fmtDay(d.due_on)}</td><td className="text-end tabular-nums">{fmtMoney(d.principal)}</td><td className="text-end tabular-nums">{fmtMoney(d.interest)}</td><td className="text-end tabular-nums">{fmtMoney(d.tax + d.fee)}</td><td className="text-end font-medium tabular-nums">{fmtMoney(whole(d))}</td></tr>)}</tbody></table></div></details>}
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">{own ? <button type="button" onClick={() => { setOwn(null); setPaste(false); }} className="text-gold hover:underline">{tx('Work it out from the rate again')}</button> : <button type="button" onClick={() => setPaste(!paste)} className="text-gold hover:underline">{tx('The bank sent its own table')}</button>}
          {!rest && !!amount && dues.length > 0 && <span className="text-muted">{tx('Last payment: {d}', { d: fmtDay(dues[dues.length - 1].due_on) })}</span>}</div>
        {paste && !own && <div className="mt-2 space-y-1.5"><textarea rows={4} aria-label={tx('Table of the bank')} placeholder={tx('Copy the table from Excel, the web page or the PDF of the bank and paste it here. Columns: day, principal, interest, tax')} className="input" onChange={(e) => { const r = readDues(e.target.value); setSkipped(r.skipped); if (r.dues.length) setOwn(r.dues); }} />
          <p className="text-[12px] text-muted">{skipped ? tx('No payment was found in it. Each line needs a day and an amount.') : tx('The titles may stand in the first line, in Turkish or English.')}</p></div>}
      </div>

      {!rest && <><label className="flex items-start gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="floating" defaultChecked={loan?.floating} className="mt-0.5" /><span>{tx('The bank may change the rate')}<span className="block text-[12px] text-muted">{tx('Its instalments stand in the weekly cash as “likely”, not as “certain”')}</span></span></label>
        {!need && <label className="flex items-start gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="running" checked={running} onChange={(e) => setRunning(e.target.checked)} className="mt-0.5" /><span>{tx('We have it already')}<span className="block text-[12px] text-muted">{tx('The money came on that day and stands in the books; nothing is posted now')}</span></span></label>}
        <Field label={tx('Security')} hint={tx('Mortgage, pledge, guarantor')}><input name="collateral" maxLength={500} defaultValue={loan?.collateral ?? ''} className="input" /></Field>
        <Field label={tx('Account in the books')} hint={tx('Empty: 300, longer than a year 400, leasing 309')}><input name="account" maxLength={20} defaultValue={loan?.account ?? ''} className="input" /></Field></>}
      <MoreFields what={[tx('Tax on the interest, %'), tx('Fee kept on the first day'), tx('Note')].join(', ')}>
        <Field label={tx('Tax on the interest, %')} hint={tx('In Türkiye the bank adds 5% BSMV to a commercial loan in lira')}><input name="tax_pct" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} className="input tabular-nums" /></Field>
        {!rest && <Field label={tx('Fee kept on the first day')} hint={tx('File fee, commission, insurance')}><AmountInput value={fee} onChange={setFee} /></Field>}
        <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={rest ? '' : loan?.note ?? ''} className="input" /></Field>
      </MoreFields>
      <button className="btn-gold sm:col-span-2" disabled={!fits}>{rest ? tx('Save the new plan') : need ? tx('Save the offer') : tx('Save')}</button>
    </form>);
}
