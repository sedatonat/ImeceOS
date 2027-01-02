import DateField from '@/components/DateField';
import { Field, MoreFields, Select } from '@/components/ui';
import { LETTER_STATUS, type Bank, type Letter } from '@/lib/financing';
import { amountInput } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { tx } from '@/lib/tx';
import { saveLetter } from '../actions';

export type OrderPick = { id: string; number: string; title: string | null; currency: string; project_id: string | null; vendor_id: string | null; vendors: { name: string } | null; total?: number };
const CURRENCIES = ['USD', 'EUR', 'TRY', 'GBP'];

/** What stands on a letter of credit. Supplier and project are taken from the order, so they are not asked. */
export default function LetterForm({ c, banks, projects, orders, po, today }: { c?: Letter; banks: Bank[]; projects: { id: string; name: string }[]; orders: OrderPick[]; po?: OrderPick; today: string }) {
  const papers = c ? c.papers ?? '' : [tx('Commercial invoice'), tx('Bill of lading'), tx('Packing list'), tx('Certificate of origin'), tx('Insurance policy')].join('\n'), known = !c?.po_id || orders.some((o) => o.id === c.po_id);
  return (
    <form action={saveLetter} className="grid grid-cols-1 gap-3 sm:grid-cols-2" key={c?.id ?? po?.id ?? 'new'}>
      {c && <input type="hidden" name="id" value={c.id} />}{c && !known && <input type="hidden" name="po_id" value={c.po_id!} />}{c?.vendor_id && <input type="hidden" name="vendor_id" value={c.vendor_id} />}
      <Field label={tx('Bank')} required><Select name="bank_id" required defaultValue={c?.bank_id ?? ''} className="input"><option value="">{tx('Choose')}</option>{banks.filter((b) => b.kind === 'bank' || b.id === c?.bank_id).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
      <Field label={tx('Where it stands')}><Select name="status" defaultValue={c?.status ?? 'asked'} className="input">{Object.entries(LETTER_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      {known && <Field label={tx('Order')} wide hint={tx('Whoever opens the order sees the last day of shipment there')}><Select name="po_id" defaultValue={c?.po_id ?? po?.id ?? ''} className="input"><option value="">{tx('Without an order')}</option>{orders.map((o) => <option key={o.id} value={o.id}>{[o.number, o.vendors?.name, o.title].filter(Boolean).join(' · ')}</option>)}</Select></Field>}
      <Field label={tx('Number')} hint={tx('Of the bank; empty while it is only asked for')}><input name="number" maxLength={60} defaultValue={c?.number ?? ''} className="input" /></Field>
      <Field label={tx('Amount')} required><span className="flex gap-2"><input name="amount" required inputMode="decimal" defaultValue={c ? amountInput(c.amount) : po?.total ? amountInput(po.total) : ''} className="input min-w-0 flex-1 tabular-nums" /><Select name="currency" aria-label={tx('Currency')} defaultValue={c?.currency ?? po?.currency ?? 'USD'} className="input !w-24">{CURRENCIES.map((x) => <option key={x}>{x}</option>)}</Select></span></Field>
      <Field label={tx('Opened on')}><DateField name="opened_on" max={today} defaultValue={c?.opened_on ?? ''} /></Field><Field label={tx('Last day of shipment')}><DateField name="ship_by" defaultValue={c?.ship_by ?? ''} /></Field>
      <Field label={tx('Ends on')} hint={tx('The documents have to be at the bank by then')}><DateField name="valid_until" defaultValue={c?.valid_until ?? ''} /></Field>
      <Field label={tx('Paid after')} hint={tx('Days after the documents; 0 = at sight')}><input name="pay_days" inputMode="numeric" defaultValue={numberInput(c?.pay_days ?? 0)} className="input tabular-nums" /></Field>
      <Field label={tx('Project')} hint={tx('Only without an order')}><Select name="project_id" defaultValue={c?.project_id ?? ''} className="input"><option value="">{tx('Whole company')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
      <MoreFields what={[tx('Goods ordered'), tx('Days to present the documents'), tx('Tolerance, %'), tx('Documents the bank asks for'), tx('Note')].join(', ')}>
        <Field label={tx('Goods ordered')} wide><input name="goods" maxLength={300} defaultValue={c?.goods ?? po?.title ?? ''} className="input" /></Field>
        <Field label={tx('Days to present the documents')} hint={tx('Counted from the shipment, usually 21')}><input name="present_days" inputMode="numeric" defaultValue={numberInput(c?.present_days ?? 21)} className="input tabular-nums" /></Field>
        <Field label={tx('Tolerance, %')} hint={tx('How far the documents may go above the amount')}><input name="over_pct" inputMode="decimal" defaultValue={amountInput(c?.over_pct ?? 0, 6)} className="input tabular-nums" /></Field>
        <Field label={tx('Documents the bank asks for')} wide hint={tx('One in each line')}><textarea name="papers" rows={5} maxLength={1000} defaultValue={papers} className="input" /></Field>
        <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={c?.note ?? ''} className="input" /></Field>
      </MoreFields>
      <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
    </form>);
}
