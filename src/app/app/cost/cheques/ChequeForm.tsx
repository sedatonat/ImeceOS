'use client';
import { decimalInput } from '@/lib/format';
import { useState } from 'react';
import AmountInput from '@/components/AmountInput';
import DateField from '@/components/DateField';
import { Field } from '@/components/ui';
import type { Paper, Till } from '@/lib/cash-desk-server';
import { CHEQUE_KIND } from '@/lib/cheques';
import { tx } from '@/lib/tx';
import { moveCheque, newCheque } from './actions';
import { PaperList, usePapers } from './Papers';

type Named = { id: string; name: string };

/** A cheque or a note that changes hands: who, how much, until when, and which invoices it pays. */
export function ChequeForm({ side, people, papers, tills, projects, currencies, today, who: first }: { side: 'in' | 'out'; people: Named[]; papers: Paper[]; tills: Till[]; projects: Named[]; currencies: string[]; today: string; who?: string }) {
  const out = side === 'out', banks = tills.filter((t) => t.kind === 'bank');
  const [who, setWho] = useState(first ?? ''), [kind, setKind] = useState('cheque'), [account, setAccount] = useState(banks[0]?.id ?? ''), [own, setOwn] = useState(currencies[0] ?? 'TRY');
  const currency = out ? banks.find((b) => b.id === account)?.currency ?? 'TRY' : own, mine = papers.filter((p) => p.who === who && p.currency === currency), st = usePapers(mine);
  return (
    <form action={newCheque} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="side" value={side} /><input type="hidden" name="pays" value={st.json} /><input type="hidden" name="amount" value={decimalInput(st.amount)} />{!out && <input type="hidden" name="currency" value={currency} />}
      <Field label={out ? tx('Supplier') : tx('Customer')} required wide><select name="who" required value={who} onChange={(e) => { setWho(e.target.value); st.clear(); }} className="input"><option value="" disabled>{tx('Choose')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label={tx('Type')}><select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className="input">{Object.entries(CHEQUE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label={kind === 'note' ? tx('Note no.') : tx('Cheque no.')} required><input name="number" required maxLength={60} className="input" /></Field>
      {out ? <Field label={tx('Our bank account')} required><select name="account" required value={account} onChange={(e) => { setAccount(e.target.value); st.clear(); }} className="input">{banks.map((b) => <option key={b.id} value={b.id}>{b.name} · {b.currency}</option>)}</select></Field>
        : <><Field label={tx('Bank on the paper')}><input name="bank" maxLength={120} className="input" /></Field><Field label={tx('Drawer')} hint={tx('Only if it is not the customer')}><input name="drawer" maxLength={200} className="input" /></Field>
          <Field label={tx('Currency')}><select value={own} onChange={(e) => { setOwn(e.target.value); st.clear(); }} className="input">{currencies.map((c) => <option key={c}>{c}</option>)}</select></Field></>}
      <Field label={out ? tx('Given on') : tx('Taken on')} required><DateField name="on" required max={today} defaultValue={today} /></Field>
      <Field label={tx('Date on the paper')} required hint={out ? tx('The account must be covered on this day') : tx('It can be shown to the bank from this day on')}><DateField name="due" required /></Field>
      {who && <fieldset className="sm:col-span-2"><legend className="label">{tx('Which invoices does it pay?')}</legend><PaperList papers={mine} state={st} currency={currency} today={today} /></fieldset>}
      <Field label={tx('Amount')} required><AmountInput value={st.amount} onChange={st.setAmount} required className="text-end" /></Field>
      <Field label={tx('Project')}><select name="project_id" defaultValue="" className="input"><option value="">{tx('No project')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      {kind === 'cheque' && <label className="flex items-center gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="same_place" defaultChecked />{tx('Payable in the city where it was written: shown to the bank within 10 days, otherwise within a month')}</label>}
      <Field label={tx('Note')} wide><input name="note" maxLength={500} className="input" /></Field>
      <button className="btn-gold sm:col-span-2" disabled={!who || !st.amount || st.rest < 0}>{tx('Save')}</button>
    </form>
  );
}
/** A customer's cheque is passed on to a supplier instead of money. */
export function PassOn({ id, amount, currency, people, papers, today }: { id: string; amount: number; currency: string; people: Named[]; papers: Paper[]; today: string }) {
  const [who, setWho] = useState(''), mine = papers.filter((p) => p.who === who && p.currency === currency), st = usePapers(mine, amount);
  return (
    <form action={moveCheque} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="endorsed" /><input type="hidden" name="pays" value={st.json} />
      <Field label={tx('Supplier')} required><select name="who" required value={who} onChange={(e) => { setWho(e.target.value); st.clear(); }} className="input"><option value="" disabled>{tx('Choose')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label={tx('Date')} required><DateField name="on" required max={today} defaultValue={today} /></Field>
      {who && <div className="sm:col-span-2"><PaperList papers={mine} state={st} currency={currency} today={today} /></div>}
      <button className="btn-ghost sm:col-span-2" disabled={!who || st.rest < 0}>{tx('Pass it on')}</button>
    </form>
  );
}
