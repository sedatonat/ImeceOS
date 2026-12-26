import { addPayment } from '@/app/app/cost/actions';
import { tillFor, type Till } from '@/lib/cash-desk-server';
import { todayIst } from '@/lib/day';
import { amountInput } from '@/lib/format';
import { tx } from '@/lib/tx';
import DateField from './DateField';

/** Money that leaves for an approved invoice or a subcontractor's month: the day, the amount and the account. The last payment closes the record. */
export default function PayForm({ kind, id, open, currency, cash, main }: { kind: string; id: string; open: number; currency: string; cash: Till[]; main?: boolean }) {
  const same = cash.filter((c) => c.currency === currency), tills = same.length ? same : cash, today = todayIst();
  return (
    <form action={addPayment} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[150px_160px_minmax(0,1fr)_auto]">
      <label className="text-[11px] text-muted">{tx('Date')}<DateField name="paid_on" max={today} defaultValue={today} /></label>
      <label className="text-[11px] text-muted">{tx('Amount')}<input name="amount" required inputMode="decimal" defaultValue={amountInput(open)} className="input text-end" /></label>
      {tills.length > 0 && <label className="text-[11px] text-muted max-sm:col-span-2">{tx('From which account')}<select name="cash_account_id" className="input" defaultValue={tillFor(tills, currency)?.id}>{tills.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.currency}</option>)}</select></label>}
      <button className={`${main ? 'btn-gold' : 'btn-ghost'} justify-self-start max-sm:col-span-2`}>{tx('Save payment')}</button><input type="hidden" name={kind === 'invoice' ? 'invoice_id' : 'hakedis_id'} value={id} />
    </form>
  );
}
