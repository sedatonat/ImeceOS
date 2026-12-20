import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
export default function CostForm({ level, hidden, action, currencies }: { currencies?: string[]; level: string; hidden: Record<string, string>; action: (f: FormData) => Promise<void> }) {
  return (
    <form action={action} className="mt-3 grid gap-2">
      <input type="hidden" name="level" value={level} />
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="grid grid-cols-2 gap-1"><input name="invoice_no" required placeholder={tx('Invoice no.')} className="input" /><DateField name="invoice_date" required className="input" /></div>
      <input name="invoice_type" list="dl-invoice-type" placeholder={tx('Invoice type')} className="input" />
      <datalist id="dl-invoice-type">{[tx('Freight'), tx('Customs'), tx('Port'), tx('Insurance'), tx('Demurrage'), tx('Inland haulage')].map((x) => <option key={x} value={x} />)}</datalist>
      <input name="company" required placeholder={tx('Issuing company')} className="input" />
      <input name="issued_to" required placeholder={tx('Billed company')} className="input" />
      <input name="description" placeholder={tx('Description (freight, customs, port…)')} className="input" />
      <div className="grid grid-cols-2 gap-1"><input name="amount" required placeholder={tx('Amount')} className="input" /><select name="currency" className="input">{(currencies?.length ? currencies : ['USD', 'EUR', 'TRY']).map((c) => <option key={c}>{c}</option>)}</select></div>
      <input name="cost_code" placeholder={tx('Cost code')} className="input" />
      <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="is_backcharge" /> {tx('Backcharge')}</label>
      <label className="text-[11px] text-muted">{tx('Backcharge date')}<DateField name="backcharge_date" className="input" /></label>
      <button className="btn-gold">{tx('Add')}</button>
    </form>
  );
}
