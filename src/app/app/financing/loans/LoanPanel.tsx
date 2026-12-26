import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { Bar, Field, Pill, Props, Select, SidePanel, type Tone } from '@/components/ui';
import { dayDiff } from '@/lib/claims';
import type { loadProjects } from '@/lib/design-server';
import { costOf, PER, PLAN_NAME, whole, yearlyCost, type Bank, type DueRow, type Loan, type LoanState } from '@/lib/financing';
import { loadFnTills } from '@/lib/financing-server';
import { amountInput, fmtDay, fmtMoney, fmtNum } from '@/lib/format';
import { tx } from '@/lib/tx';
import { choose, dropLoan, linkInvoice, moneyCame, payDue, saveLoanNote, undoDue, undoMoney } from '../actions';
import LoanForm from '../LoanForm';
import { money } from '../parts';

/** One loan or lease: the next payment first, then its plan, its terms and its contract. */
export default async function LoanPanel({ s, l, dues, st, bank, banks, projects, rights, today, doing, due, close, at }: { s: SupabaseClient; l: Loan; dues: DueRow[]; st: LoanState; bank: string; banks: Bank[]; projects: Awaited<ReturnType<typeof loadProjects>>; rights: Set<string>; today: string; doing?: string; due?: string; close: string; at: (doing?: string, due?: string) => string }) {
  const cur = l.currency, change = rights.has('financing.loans.change'), pays = rights.has('financing.payments.change'), live = l.status === 'active', lease = l.kind === 'lease', target = doing === 'pay' || doing === 'invoice' ? dues.find((d) => d.id === due) ?? st.next : null;
  const [tills, linked, bills] = await Promise.all([pays && (doing === 'pay' || doing === 'money') ? loadFnTills(s) : [], dues.some((d) => d.invoice_id) ? s.from('invoices').select('id, invoice_no, status').in('id', dues.filter((d) => d.invoice_id).map((d) => d.invoice_id!)).then((r) => r.data ?? []) : [],
    doing === 'invoice' && pays ? s.from('invoices').select('id, invoice_no, invoice_date, net_amount, vat_amount, vendors(name)').eq('currency', cur).in('status', ['received', 'matched', 'approved', 'paid']).order('invoice_date', { ascending: false }).order('id').limit(200).then((r) => (r.data ?? []) as any[]) : []]);
  const bill = new Map(linked.map((i: any) => [i.id, i])), settled = (d: DueRow) => !!d.paid_on || bill.get(d.invoice_id ?? '')?.status === 'paid', begun = !!l.journal_id || dues.some((d) => d.paid_on || d.invoice_id), last = [...dues].reverse().find((d) => d.paid_on), year = yearlyCost(l.amount - l.fee, l.money_on ?? l.start_on, dues);
  const stateOf = (d: DueRow): [Tone, string] => d.paid_on ? ['ok', tx('Paid on {d}', { d: fmtDay(d.paid_on) })] : d.invoice_id ? [settled(d) ? 'ok' : 'info', `${tx('Invoice')} ${bill.get(d.invoice_id)?.invoice_no ?? ''}`] : d.due_on < today ? ['danger', tx('{n} days late', { n: dayDiff(d.due_on, today) })] : ['muted', dayDiff(today, d.due_on) <= 30 ? tx('in {n} days', { n: dayDiff(today, d.due_on) }) : ''];
  const H = ({ k, id }: { k?: string; id?: string }) => <><input type="hidden" name="id" value={l.id} />{id && <input type="hidden" name="due" value={id} />}<input type="hidden" name="back" value={at(k)} /></>, forming = ['pay', 'money', 'edit', 'plan', 'invoice', 'note'].includes(doing ?? '');
  const tab = (k: string, label: string, main?: boolean) => <Link href={at(doing === k ? undefined : k)} scroll={false} aria-current={doing === k ? 'true' : undefined} className={main && !forming ? 'btn-gold' : `btn-ghost ${doing === k ? '!bg-gold/15' : ''}`}>{label}</Link>;
  const shown = doing === 'lines' || dues.length <= 10 ? dues : [...dues.filter(settled).slice(-2), ...dues.filter((d) => !settled(d)).slice(0, 8)];
  const Account = () => <Field label={tx('From which account')} required><select name="account" required className="input" defaultValue={tills.find((t) => t.currency === cur)?.id ?? ''}><option value="">{tx('Choose')}</option>{tills.filter((t) => t.currency === cur).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>;
  const Booked = ({ hint }: { hint: string }) => <label className="flex items-start gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="booked" className="mt-0.5" /><span>{tx('It stands in the books already')}<span className="block text-[12px] text-muted">{hint}</span></span></label>;
  return (
    <SidePanel wide title={l.title} sub={[lease ? tx('Leasing') : tx('Bank loan'), bank, l.number].filter(Boolean).join(' · ')} close={close}>
      <div className="space-y-5">
        {live && !l.money_on && <p className="rounded-xl border border-info/40 bg-info/10 px-3 py-2 text-[13px]">{lease ? tx('The leased machine is expected on {d}.', { d: fmtDay(l.start_on) }) : tx('{a} is expected on {d}.', { a: money(l.amount - l.fee, cur), d: fmtDay(l.start_on) })}</p>}
        {l.status === 'closed' && <p className="rounded-xl border border-border bg-canvas px-3 py-2 text-[13px]">{tx('Paid back in full on {d}.', { d: fmtDay(l.closed_on) })}</p>}
        {l.money_on && <div><div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 text-[13px]"><span className="tabular-nums">{tx('{a} of {b} is still owed', { a: money(st.left, cur), b: money(l.amount, cur) })}</span>{st.next && <span className={st.next.due_on < today ? 'font-medium text-danger' : 'text-muted'}>{tx('Next: {a} on {d}', { a: money(whole(st.next), cur), d: fmtDay(st.next.due_on) })}</span>}</div><Bar h={10} value={l.amount - st.left} max={l.amount} tone="ok" /></div>}

        {(change || pays) && live && <nav className="flex flex-wrap gap-2" aria-label={tx('What to do')}>
          {pays && !l.money_on && tab('money', lease ? tx('The machine has come') : tx('The money has come'), true)}{pays && st.next && l.money_on && tab('pay', tx('Enter the payment'), true)}{pays && lease && st.next && l.money_on && tab('invoice', tx('It came with an invoice'))}
          {change && l.money_on && st.next && tab('plan', tx('Change the rest of the plan'))}{change && (begun ? tab('note', tx('Edit')) : tab('edit', tx('Edit')))}
          {rights.has('financing.loans.decide') && l.need_id && !l.money_on && <form action={choose}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="again" value="true" /><input type="hidden" name="back" value={`/app/financing/offers?need=${l.need_id}`} /><button className="btn-ghost">{tx('Take the choice back')}</button></form>}</nav>}

        {doing === 'money' && pays && live && !l.money_on && <form action={moneyCame} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3 sm:grid-cols-2"><H />
          <Field label={lease ? tx('Handed over on') : tx('Came on')} required hint={l.plan === 'own' ? undefined : tx('The days of the plan move with it')}><DateField name="on" required defaultValue={l.start_on < today ? l.start_on : today} /></Field>
          {!lease && <Field label={tx('Into which account')} required><select name="account" required className="input" defaultValue={tills.find((t) => t.currency === cur)?.id ?? ''}><option value="">{tx('Choose')}</option>{tills.filter((t) => t.currency === cur).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}
          <p className="text-[12px] text-muted sm:col-span-2">{lease ? tx('Nothing is posted: the invoices of the leasing company come one by one.') : l.fee ? tx('{a} comes in, {f} is kept by the bank as a fee.', { a: money(l.amount - l.fee, cur), f: money(l.fee, cur) }) : tx('{a} comes in.', { a: money(l.amount, cur) })}</p>
          {!lease && <Booked hint={tx('Nothing is posted a second time')} />}<button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>}

        {doing === 'pay' && pays && target && <form action={payDue} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3 sm:grid-cols-2" key={target.id}><H id={target.id} />
          <p className="text-[13px] sm:col-span-2">{tx('Payment {n} of {m}, due on {d}: {a} principal', { n: target.no, m: dues.length, d: fmtDay(target.due_on), a: money(target.principal, cur) })}</p>
          <Field label={tx('Paid on')} required><DateField name="on" required defaultValue={target.due_on < today ? target.due_on : today} /></Field><Account />
          <Field label={tx('Interest')} hint={tx('As the bank took it')}><input name="interest" inputMode="decimal" defaultValue={amountInput(target.interest)} className="input tabular-nums" /></Field>
          <span className="grid grid-cols-2 gap-2"><Field label={tx('Tax')}><input name="tax" inputMode="decimal" defaultValue={amountInput(target.tax)} className="input tabular-nums" /></Field><Field label={tx('Fee')}><input name="fee" inputMode="decimal" defaultValue={amountInput(target.fee)} className="input tabular-nums" /></Field></span>
          <Booked hint={tx('Only the plan is marked as paid')} /><button className="btn-gold sm:col-span-2">{tx('Enter the payment')}</button></form>}

        {doing === 'invoice' && pays && target && <form action={linkInvoice} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3" key={target.id}><H id={target.id} />
          <p className="text-[13px]">{tx('Payment {n}, due on {d}: {a}', { n: target.no, d: fmtDay(target.due_on), a: money(whole(target), cur) })}</p>
          <Field label={tx('Invoice of the leasing company')} required hint={tx('It is approved and paid like every other invoice; the payment here closes with it')}><select name="invoice_id" required defaultValue="" className="input"><option value="">{tx('Choose')}</option>{bills.map((i) => <option key={i.id} value={i.id}>{`${i.invoice_no} · ${i.vendors?.name ?? ''} · ${fmtDay(i.invoice_date)} · ${fmtMoney(Number(i.net_amount) + Number(i.vat_amount))} ${cur}`}</option>)}</select></Field>
          <button className="btn-gold">{tx('Save')}</button></form>}

        {doing === 'plan' && change && st.next && <div className="rounded-xl border border-border p-3"><LoanForm loan={l} banks={banks} projects={projects.live} today={today} back={at()} rest={{ left: st.left - dues.filter((d) => d.invoice_id && !d.paid_on).reduce((a, d) => a + d.principal, 0), from: last?.due_on ?? l.money_on ?? l.start_on, dues: dues.filter((d) => !d.paid_on && !d.invoice_id) }} /></div>}
        {doing === 'edit' && change && !begun && <div className="rounded-xl border border-border p-3"><LoanForm loan={l} banks={banks} projects={projects.live} today={today} /></div>}
        {doing === 'note' && change && <form action={saveLoanNote} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3 sm:grid-cols-2"><H />
          <Field label={tx('Name')} required><input name="title" required maxLength={160} defaultValue={l.title} className="input" /></Field><Field label={tx('Contract number')}><input name="number" maxLength={60} defaultValue={l.number ?? ''} className="input" /></Field>
          <Field label={tx('Project')}><Select name="project_id" defaultValue={l.project_id ?? ''} className="input"><option value="">{tx('Whole company')}</option>{projects.list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field><Field label={tx('Account in the books')}><input name="account" maxLength={20} defaultValue={l.account} className="input" /></Field>
          <Field label={tx('Security')} wide><input name="collateral" maxLength={500} defaultValue={l.collateral ?? ''} className="input" /></Field><Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={l.note ?? ''} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>}

        <Props rows={[[tx('Interest rate'), `${tx('{n}%', { n: fmtNum(l.rate, l.rate % 1 ? 2 : 0) })} ${PER[l.rate_per]}${l.floating ? ` · ${tx('may change')}` : ''}`], [tx('Costs a year, with everything'), year === null ? '—' : tx('{n}%', { n: fmtNum(year, 1) })], [tx('Interest, tax and fees together'), money(costOf(dues, l.fee), cur)], [tx('How it is paid back'), PLAN_NAME[l.plan]],
          [tx('Project'), projects.of(l.project_id)?.name ?? tx('Whole company')], ...(l.collateral ? [[tx('Security'), l.collateral] as [string, string]] : []), ...(l.note ? [[tx('Note'), l.note] as [string, string]] : [])]} />

        <div><p className="mb-2 flex items-baseline justify-between gap-3 text-[13px] font-semibold"><span>{tx('Payment plan')}</span>{shown.length < dues.length && <Link href={at('lines')} scroll={false} className="text-[12px] font-normal text-gold hover:underline">{tx('All {n} payments', { n: dues.length })}</Link>}</p>
          <div className="overflow-x-auto"><table className="tbl w-full min-w-[620px] text-[13px]"><thead><tr><th>{tx('Day')}</th><th className="!text-end">{tx('Principal')}</th><th className="!text-end">{tx('Interest, tax, fees')}</th><th className="!text-end">{tx('Total')}</th><th /></tr></thead>
            <tbody>{shown.map((d) => { const [tone, t] = stateOf(d); return <tr key={d.id}><td className="whitespace-nowrap tabular-nums">{fmtDay(d.due_on)}</td><td className="text-end tabular-nums">{fmtMoney(d.principal)}</td><td className="text-end tabular-nums">{fmtMoney(d.interest + d.tax + d.fee)}</td><td className="text-end font-medium tabular-nums">{fmtMoney(whole(d))}</td>
              <td className="text-end"><span className="inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1">{t && <Pill tone={tone}>{t}</Pill>}
                {pays && d.paid_on && last?.id === d.id && <form action={undoDue}><H id={d.id} /><ConfirmButton className="text-[12px] text-gold hover:underline" title={tx('Take this payment back?')} message={tx('Its entry in the books is reversed and the payment is open again.')} confirmLabel={tx('Take it back')}>{tx('Take it back')}</ConfirmButton></form>}
                {pays && d.invoice_id && !settled(d) && <form action={linkInvoice}><H id={d.id} /><button className="text-[12px] text-gold hover:underline">{tx('Take the invoice off')}</button></form>}</span></td></tr>; })}</tbody></table></div></div>

        <div><p className="mb-2 text-[13px] font-semibold">{tx('Contract and papers')}</p><Files supabase={s} type="fn_loan" id={l.id} back={at()} can={change} /></div>
        {pays && l.journal_id && !dues.some((d) => d.paid_on || d.invoice_id) && <form action={undoMoney}><H /><ConfirmButton className="text-[12px] text-gold hover:underline" title={tx('Take the money back out of the books?')} message={tx('The entry is reversed; the loan waits for its money again.')} confirmLabel={tx('Take it back')}>{tx('The money was entered by mistake')}</ConfirmButton></form>}
        {change && !l.journal_id && !dues.some((d) => d.journal_id || d.invoice_id) && !(live && l.need_id) && <form action={dropLoan}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="back" value="/app/financing/loans" /><DeleteButton whole what={l.title} /></form>}
      </div>
    </SidePanel>);
}
