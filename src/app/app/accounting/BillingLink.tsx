import { Select } from '@/components/ui';
import Link from 'next/link';
import DateField from '@/components/DateField';
import { createClient } from '@/lib/supabase/server';
import { accPerms, money, SALES_STATUS_TR, todayIso } from '@/lib/accounting';
import { invoiceFromBilling, setContractParty } from './actions';
import { tx } from '@/lib/tx';

/**
 * "Accounting" box on the client progress payment screen: the contract's account and sales invoice.
 * Shows nothing to users without accounting permission.
 */
export default async function BillingLink({ billing, contract }: { billing: { id: string; status: string }; contract: { id: string; party_id?: string | null; client_name?: string | null } | null }) {
  const supabase = createClient();
  const P = await accPerms(supabase);
  if (!P.view && !P.sales) return null;
  const [{ data: inv }, { data: parties }] = await Promise.all([
    supabase.from('acc_sales_invoices').select('id, number, status, receivable, currency').eq('billing_id', billing.id).neq('status', 'cancelled').maybeSingle(),
    P.sales && contract ? supabase.from('acc_parties').select('id, code, name').eq('is_active', true).in('kind', ['customer', 'other']).order('name') : Promise.resolve({ data: [] as any[] }),
  ]);
  const ready = ['certified', 'paid'].includes(billing.status);
  return (
    <div className="card mx-4 mb-6 flex flex-wrap items-end gap-3 p-4 sm:mx-6">
      <p className="w-full text-[13px] font-semibold">{tx('Accounting')}</p>
      {contract && P.sales && (
        <form action={setContractParty} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="contract_id" value={contract.id} /><input type="hidden" name="billing_id" value={billing.id} />
          <label className="text-[11px] text-muted">{tx('Client account')}
            <Select name="party_id" defaultValue={contract.party_id ?? ''} className="input !w-64"><option value="">— {contract.client_name ? tx('open under name: {client_name}', { client_name: contract.client_name }) : tx('select')} —</option>
              {(parties ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</Select>
          </label>
          <button className="btn-ghost">{tx('Link')}</button>
        </form>)}
      {inv ? (
        <Link href={`/app/accounting/sales/${inv.id}`} className="btn-ghost">{tx('Sales invoice')} {inv.number} · {SALES_STATUS_TR[inv.status]} · {money(inv.receivable)} {inv.currency} →</Link>
      ) : ready && P.sales ? (
        <form action={invoiceFromBilling} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="billing_id" value={billing.id} />
          <label className="text-[11px] text-muted">{tx('Invoice date')}<DateField name="date" defaultValue={todayIso()} className="input" /></label>
          <button className="btn-gold">{tx('Issue sales invoice')}</button>
        </form>
      ) : <p className="text-[12px] text-muted">{ready ? tx('No sales invoice issued.') : tx('The sales invoice is issued after client approval.')}</p>}
    </div>
  );
}
