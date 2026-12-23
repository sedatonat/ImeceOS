import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { CostNav } from '../nav';
import { addPayment } from '../actions';
import PayDocs from '@/components/PayDocs';
import { gaps, payDocs } from '@/lib/payment-docs';
import { tx } from '@/lib/tx';

export default async function Odemeler() {
  const { supabase } = await requireActive();
  const [{ data: rows, error }, { data: vendors }, { data: cash }] = await Promise.all([
    supabase.from('v_payables').select('*').gt('open_amount', 0).order('due_date', { nullsFirst: false }).limit(500),
    supabase.from('vendors').select('id, name').neq('status', 'candidate'),
    supabase.from('acc_cash_accounts').select('id, name, kind, currency, is_default').eq('is_active', true).order('is_default', { ascending: false }).order('name'),
  ]);
  const docs = await payDocs(supabase, (rows ?? []) as any[]);
  const short = (rows ?? []).filter((r) => gaps(docs.of(r.vendor_id, r.project_id)).length).length;
  const name = new Map((vendors ?? []).map((v) => [v.id, v.name]));
  const today = new Date().toISOString().slice(0, 10);
  // Vendor balance: currencies are not mixed.
  const balance = new Map<string, number>();
  for (const r of rows ?? []) { const k = `${name.get(r.vendor_id) ?? '—'} · ${r.currency}`; balance.set(k, (balance.get(k) ?? 0) + Number(r.open_amount)); }
  return (
    <div>
      <PageHead title={tx('Payment list')} kicker={tx('Open amounts of approved invoices and subcontractor progress payments, by due date')} />
      <CostNav at="/app/cost/payments" />
      <div className="space-y-4 p-4 sm:p-6">
        {error && <p className="text-sm text-danger">{tx('Could not read the list: {message}', { message: error.message })}</p>}
        {short > 0 && <p className="text-[13px]"><span className="font-semibold text-danger">{tx('{n} payments go to vendors with a missing document.', { n: short })}</span> <Link href="/app/vendors/documents" className="text-gold hover:underline">{tx('See the documents')}</Link></p>}
        {!!balance.size && <div className="flex flex-wrap gap-2">{Array.from(balance).map(([k, v]) => <span key={k} className="card px-3 py-1.5 text-[13px]">{k}: <b className="num">{fmtNum(v)}</b></span>)}</div>}
        {!rows?.length && !error && <p className="text-sm text-muted">{tx('No approved records to pay.')}</p>}
        {(rows ?? []).map((r) => (
          <section key={r.id} className="card flex flex-wrap items-end gap-3 p-3 text-sm">
            <div className="min-w-[220px] flex-1">
              <Link href={`/app/cost/${r.kind === 'invoice' ? 'invoices' : 'progress-payments'}/${r.id}`} className="font-semibold text-gold">{r.kind === 'invoice' ? tx('Invoice') : tx('Progress payment')} {r.ref}</Link>
              <p className="text-muted">{name.get(r.vendor_id) ?? '—'}</p>
              <p className={r.due_date && r.due_date < today ? 'text-danger' : 'text-muted'}>{tx('Due {due_date}', { due_date: fmtDate(r.due_date) })}</p>
            </div>
            <p className="num">{tx('total {total} · paid {paid} ·', { total: fmtNum(r.total), paid: fmtNum(r.paid) })} <b>{tx('open {open_amount}', { open_amount: fmtNum(r.open_amount) })} {r.currency}</b></p>
            <form action={addPayment} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name={r.kind === 'invoice' ? 'invoice_id' : 'hakedis_id'} value={r.id} />
              <label className="text-[11px] text-muted">{tx('Date')}<DateField name="paid_on" defaultValue={today} className="input !w-36" /></label>
              <label className="text-[11px] text-muted">{tx('Amount')}<input name="amount" required inputMode="decimal" defaultValue={numberInput(r.open_amount)} className="input !w-32 text-end" /></label>
              {!!cash?.length && <label className="text-[11px] text-muted">{tx('From which account')}<select name="cash_account_id" className="input !w-48" defaultValue={(cash.find((c: any) => c.currency === r.currency && c.is_default) ?? cash.find((c: any) => c.currency === r.currency) ?? cash[0]).id}>{cash.map((c: any) => <option key={c.id} value={c.id}>{c.kind === 'cash' ? tx('Cash') : tx('Bank')} · {c.name} · {c.currency}</option>)}</select></label>}
              <button className="btn-ghost">{tx('Record payment')}</button>
            </form>
            <PayDocs docs={docs.of(r.vendor_id, r.project_id)} vendorId={r.vendor_id} error={docs.error} />
          </section>
        ))}
      </div>
    </div>
  );
}
