import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, Select, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { accPerms, money, RECEIPT_KIND_TR, todayIso } from '@/lib/accounting';
import { NoAccess } from '../nav';
import { addReceipt, cancelReceipt } from '../actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { numberInput } from '@/lib/number';

/** Collection: against an invoice (may be partial), as advance or on account. The entry is written automatically; cancelling writes a reversal. */
export default async function Tahsilat(props: { searchParams: Promise<{ all?: string; cari?: string; fatura?: string; durum?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.receipt) return <div><PageHead title={tx('Collection')} /><NoAccess /></div>;
  const durum = sp.durum === 'cancelled' ? 'cancelled' : 'posted';
  const [{ data: rows, error }, { data: parties }, { data: open }, { data: cash }] = await Promise.all([
    supabase.from('acc_receipts').select('*, acc_parties(name), acc_sales_invoices(number), acc_cash_accounts(name)').eq('status', durum).order('received_on', { ascending: false }).limit(300),
    supabase.from('acc_parties').select('id, code, name').eq('is_active', true).order('name'),
    supabase.from('v_acc_aging').select('doc_id, ref, party_id, party_name, open_amount, currency, due_date').eq('side', 'receivable').order('due_date'),
    supabase.from('acc_cash_accounts').select('id, name, currency, is_default').eq('is_active', true).in('kind', ['bank', 'cash']).order('name'),
  ]);
  const inv = (open ?? []).filter((o: any) => !sp.cari || o.party_id === sp.cari);
  const pick = inv.find((o: any) => o.doc_id === sp.fatura);
  return (
    <div>
      <PageHead title={tx('Collection')} kicker={tx('Accounting · 102 / 120')}
        sub={tx('A collection linked to an invoice cannot exceed the open amount; once the invoice is fully collected it becomes \'Collected\' and the linked client progress payment closes too. Advance collections are posted to 340.')} />
      <div className="space-y-4 p-4 sm:p-6">
        {P.receipt && (
          <Section title={tx('New collection')} action={<Link href="/app/cost/cheques?new=in" className="text-[13px] text-gold hover:underline">{tx('It is a cheque or a note')} →</Link>}>
            {!(cash ?? []).length ? <Empty compact title={tx('Open a bank / cash account first')} action={<Link href="/app/accounting/bank" className="btn-ghost">{tx('Bank and cash')}</Link>} /> : (
              <form action={addReceipt} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
                <Field label={tx('Invoice')} hint={tx('Empty means no invoice (advance or on account)')}>
                  <Select name="sales_invoice_id" defaultValue={pick?.doc_id ?? ''} className="input"><option value="">{tx('— No invoice —')}</option>
                    {inv.map((o: any) => <option key={o.doc_id} value={o.doc_id}>{o.ref} · {o.party_name} {tx('· open {open_amount}', { open_amount: money(o.open_amount) })} {o.currency}</option>)}</Select>
                </Field>
                <Field label={tx('Account (without invoice)')}><select name="party_id" defaultValue={sp.cari ?? ''} className="input"><option value="">—</option>{(parties ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
                <Field label={tx('Type (without invoice)')}><select name="kind" className="input"><option value="on_account">{tx('On account (120)')}</option><option value="advance">{tx('Advance (340)')}</option></select></Field>
                <Field label={tx('Bank / cash')} required><select name="cash_account_id" required defaultValue={(cash ?? []).find((c: any) => c.is_default)?.id} className="input">{(cash ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name} · {c.currency}</option>)}</select></Field>
                <Field label={tx('Date')} required><DateField name="received_on" defaultValue={todayIso()} required /></Field>
                <Field label={tx('Amount')} required><input name="amount" required inputMode="decimal" defaultValue={numberInput(pick?.open_amount)} className="input text-end" /></Field>
                <Field label={tx('Currency (without invoice)')}><select name="currency" className="input"><option>TRY</option><option>EUR</option><option>USD</option><option>GBP</option></select></Field>
                <Field label={tx('Note')}><input name="note" className="input" placeholder={tx('e.g. receipt no.')} /></Field>
                <div className="sm:col-span-2 lg:col-span-4"><button className="btn-gold">{tx('Save collection')}</button></div>
              </form>)}
          </Section>)}
        <StatusTabs cur={durum} href={(k) => `/app/accounting/collections?durum=${k}`} tabs={[{ k: 'posted', l: tx('Recorded'), tone: 'ok' }, { k: 'cancelled', l: tx('Cancelled'), tone: 'danger' }]} />
        {error && <p className="text-sm text-danger">{tx('Could not read the list: {message}', { message: error.message })}</p>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>{tx('No.')}</th><th>{tx('Date')}</th><th>{tx('Account')}</th><th>{tx('Type')}</th><th>{tx('Invoice')}</th><th>{tx('GL account')}</th><th className="text-end">{tx('Amount')}</th><th>{tx('Status')}</th><th /></tr></thead>
            <tbody>{firstRows(rows, sp).map((r: any) => (
              <tr key={r.id}>
                <td className="code">{r.number}</td><td>{fmtDate(r.received_on)}</td>
                <td><Link href={`/app/accounting/accounts/${r.party_id}`} className="hover:text-gold">{r.acc_parties?.name}</Link></td>
                <td>{RECEIPT_KIND_TR[r.kind]}</td>
                <td>{r.sales_invoice_id ? <Link href={`/app/accounting/sales/${r.sales_invoice_id}`} className="text-gold">{r.acc_sales_invoices?.number}</Link> : '—'}</td>
                <td>{r.acc_cash_accounts?.name}</td>
                <td className="text-end tabular-nums">{money(r.amount)} {r.currency}</td>
                <td><StatusPill s={r.status === 'posted' ? 'approved' : 'cancelled'} label={r.status === 'posted' ? tx('Recorded') : tx('Cancel · {a}', { a: r.cancel_reason ?? '' })} /></td>
                <td>{P.receipt && r.status === 'posted' && (
                  <details><summary className="cursor-pointer text-[12px] text-muted hover:text-danger">{tx('Cancelled')}</summary>
                    <form action={cancelReceipt} className="mt-1 flex gap-1"><input type="hidden" name="id" value={r.id} /><input name="reason" required placeholder={tx('Reason')} className="input !w-36 !py-1" /><button className="btn-danger !py-1 text-[12px]">{tx('Cancel record')}</button></form>
                  </details>)}</td>
              </tr>))}</tbody>
          </table><MoreRows of={rows?.length ?? 0} limit={300} />
          {!(rows ?? []).length && <Empty compact title={tx('No collections')} />}
        </div>
      </div>
    </div>
  );
}
