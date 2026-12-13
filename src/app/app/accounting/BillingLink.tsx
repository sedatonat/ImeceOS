import Link from 'next/link';
import DateField from '@/components/DateField';
import { createClient } from '@/lib/supabase/server';
import { accPerms, money, SALES_STATUS_TR, todayIso } from '@/lib/accounting';
import { invoiceFromBilling, setContractParty } from './actions';

/**
 * İşveren hakedişi ekranındaki "Muhasebe" kutusu: sözleşmenin carisi ve satış faturası.
 * Muhasebe yetkisi olmayan kullanıcıya hiçbir şey göstermez.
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
      <p className="w-full text-[13px] font-semibold">Muhasebe</p>
      {contract && P.sales && (
        <form action={setContractParty} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="contract_id" value={contract.id} /><input type="hidden" name="billing_id" value={billing.id} />
          <label className="text-[11px] text-muted">İşveren carisi
            <select name="party_id" defaultValue={contract.party_id ?? ''} className="input !w-64"><option value="">— {contract.client_name ? `adından açılsın: ${contract.client_name}` : 'seçin'} —</option>
              {(parties ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select>
          </label>
          <button className="btn-ghost">Bağla</button>
        </form>)}
      {inv ? (
        <Link href={`/app/accounting/sales/${inv.id}`} className="btn-ghost">Satış faturası {inv.number} · {SALES_STATUS_TR[inv.status]} · {money(inv.receivable)} {inv.currency} →</Link>
      ) : ready && P.sales ? (
        <form action={invoiceFromBilling} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="billing_id" value={billing.id} />
          <label className="text-[11px] text-muted">Fatura tarihi<DateField name="date" defaultValue={todayIso()} className="input" /></label>
          <button className="btn-gold">Satış faturası kes</button>
        </form>
      ) : <p className="text-[12px] text-muted">{ready ? 'Satış faturası kesilmedi.' : 'Satış faturası işveren onayından sonra kesilir.'}</p>}
    </div>
  );
}
