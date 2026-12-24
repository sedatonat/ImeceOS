import { tx } from '@/lib/tx';
import { COST_KIND, COST_KINDS } from '@/lib/real-cost';
import DateField from '@/components/DateField';

/** An invoice for a voyage or a shipment. A voyage invoice is shared out over its shipments by weight at once; the shares can be changed afterwards. */
export default function CostForm({ hidden, action, currencies }: { currencies?: string[]; hidden: Record<string, string>; action: (f: FormData) => Promise<void> }) {
  return (
    <form action={action} className="mt-3 grid gap-2">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <select name="kind" aria-label={tx('Invoice type')} className="input">{COST_KINDS.map((k) => <option key={k} value={k}>{COST_KIND[k]}</option>)}</select>
      <input name="company" required placeholder={tx('Issuing company')} className="input" />
      <div className="grid grid-cols-2 gap-1"><input name="invoice_no" required placeholder={tx('Invoice no.')} className="input" /><DateField name="invoice_date" required className="input" /></div>
      <div className="grid grid-cols-2 gap-1"><input name="amount" required inputMode="decimal" placeholder={tx('Amount')} className="input" /><select name="currency" className="input">{(currencies?.length ? currencies : ['USD', 'EUR', 'TRY']).map((c) => <option key={c}>{c}</option>)}</select></div>
      <details><summary className="cursor-pointer select-none text-[12px] text-muted hover:text-ink">{tx('More fields')}</summary><div className="mt-2 grid gap-2">
        <input name="issued_to" placeholder={tx('Billed company')} className="input" />
        <input name="description" placeholder={tx('Note')} className="input" />
        <input name="cost_code" placeholder={tx('Cost code')} className="input" />
        <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="is_backcharge" /> {tx('Backcharge')}</label>
        <label className="text-[11px] text-muted">{tx('Backcharge date')}<DateField name="backcharge_date" className="input" /></label></div></details>
      <button className="btn-gold">{tx('Add')}</button>
    </form>
  );
}
