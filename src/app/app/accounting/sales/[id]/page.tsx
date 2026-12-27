import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Empty, Props, Section, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { accPerms, money, SALES_STATUS_TR } from '@/lib/accounting';
import { NoAccess } from '../../nav';
import { deleteSalesDraft, setSalesStatus } from '../../actions';
import { draftFromSales } from '../../../edoc/actions';
import { tx } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';

/** Sales invoice: amount breakdown, entry, collections; issue when draft, cancel when issued. */
export default async function SalesInvoice(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.sales) return <div><PageHead title={tx('Sales invoice')} /><NoAccess /></div>;
  const { data: s } = await supabase.from('acc_sales_invoices').select('*, acc_parties(id, name, code), projects(job_no, name)').eq('id', params.id).maybeSingle();
  if (!s) notFound();
  const [{ data: rec }, { data: js }, { data: bill }, { data: ed }] = await Promise.all([
    supabase.from('acc_receipts').select('id, number, received_on, amount, status, cancel_reason').eq('sales_invoice_id', s.id).order('received_on'),
    supabase.from('acc_journals').select('id, number, kind').eq('source_table', 'acc_sales_invoices').eq('source_id', s.id).order('created_at'),
    s.billing_id ? supabase.from('fin_client_billings').select('id, period_no').eq('id', s.billing_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('edoc_documents').select('id, number, status').eq('source_type', 'sales_invoice').eq('source_id', s.id).not('status', 'in', '(rejected,cancelled)').maybeSingle(),
  ]);
  const paid = (rec ?? []).filter((r: any) => r.status === 'posted').reduce((a: number, r: any) => a + Number(r.amount), 0);
  const open = Number(s.receivable) - paid;
  const row = (l: string, v: number, sign = '') => (v ? <><dt>{l}</dt><dd className="text-end tabular-nums">{sign}{money(v)}</dd></> : null);
  return (
    <div>
      <PageHead title={`${s.number} · ${s.acc_parties?.name ?? ''}`} back={{ href: '/app/accounting/sales', label: tx('Sales invoices') }}
        status={<StatusMark s={s.status === 'issued' ? 'pending' : s.status} label={SALES_STATUS_TR[s.status]} />}
        meta={<><span>{fmtDate(s.invoice_date)}</span><span>{tx('Due {due_date}', { due_date: fmtDate(s.due_date) })}</span><span>{s.currency}</span>{bill && <Link href={`/app/cost/client-payments/${bill.id}`} className="text-gold">{tx('IPA-{a} →', { a: String(bill.period_no).padStart(2, '0') })}</Link>}</>}>
        {P.sales && s.status === 'draft' && <form action={deleteSalesDraft}><input type="hidden" name="id" value={s.id} /><DeleteButton what={`${s.number} · ${s.acc_parties?.name ?? ''}`} className="btn-ghost" whole>{tx('Delete draft')}</DeleteButton></form>}
        {ed ? <Link href={`/app/edoc?id=${ed.id}`} className="btn-ghost">{ed.number ? tx('E-document {number} →', { number: ed.number }) : tx('E-document draft →')}</Link>
          : P.sales && ['issued', 'paid'].includes(s.status) && <form action={draftFromSales}><input type="hidden" name="sales_invoice_id" value={s.id} /><button className="btn-ghost">{tx('E-invoice draft')}</button></form>}
        {P.sales && !s.billing_id && <Link href={`/app/accounting/sales?yeni=1&kopya=${s.id}`} title={tx('Fills a new invoice with the same client, text and price')} className="btn-ghost">{tx('Copy as new')}</Link>}
        {P.receipt && s.status === 'issued' && <Link href={`/app/accounting/collections?cari=${s.party_id}&fatura=${s.id}`} className="btn-ghost">{tx('Enter collection')}</Link>}
        {P.sales && s.status === 'draft' && <form action={setSalesStatus}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="to" value="issued" /><button className="btn-gold">{tx('Issue and post')}</button></form>}
      </PageHead>
      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Section title={tx('Amount breakdown')}>
            <p className="mb-3 text-[13px]">{s.description}</p>
            <dl className="grid max-w-md grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
              <dt>{tx('Amount (excl. VAT)')}</dt><dd className="text-end tabular-nums">{money(s.net_amount)}</dd>
              <dt>{tx('VAT {vat_pct}%', { vat_pct: Number(s.vat_pct) })}</dt><dd className="text-end tabular-nums">+ {money(s.vat_amount)}</dd>
              {row(tx('VAT withholding (paid by client)'), Number(s.vat_withheld), '− ')}
              {row(tx('Withholding tax'), Number(s.withholding), '− ')}
              {row(tx('Retention deduction'), Number(s.retention), '− ')}
              {row(tx('Advance recovery'), Number(s.advance_recovery), '− ')}
              {row(tx('Other deduction'), Number(s.other_deductions), '− ')}
              <dt className="border-t border-border pt-1.5 font-semibold">{tx('To be collected')}</dt><dd className="border-t border-border pt-1.5 text-end text-[16px] font-semibold tabular-nums text-gold">{money(s.receivable)} {s.currency}</dd>
              {s.status !== 'draft' && <><dt className="text-muted">{tx('Collected amount')}</dt><dd className="text-end tabular-nums text-muted">{money(paid)}</dd><dt className="font-medium">{tx('Open')}</dt><dd className="text-end font-medium tabular-nums">{money(open)}</dd></>}
            </dl>
          </Section>
          <Section title={tx('Collections')} pad={false}>
            {(rec ?? []).length ? (
              <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('No.')}</th><th>{tx('Date')}</th><th className="text-end">{tx('Amount')}</th><th>{tx('Status')}</th></tr></thead>
                <tbody>{(rec ?? []).map((r: any) => <tr key={r.id} className={r.status === 'posted' ? '' : 'text-muted line-through'}><td className="code">{r.number}</td><td>{fmtDate(r.received_on)}</td><td className="text-end tabular-nums">{money(r.amount)}</td><td>{r.status === 'posted' ? tx('Recorded') : tx('Cancel · {a}', { a: r.cancel_reason ?? '' })}</td></tr>)}</tbody></table></div>
            ) : <Empty compact title={tx('No collections')} />}
          </Section>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <Props title={tx('Invoice')} rows={[
            [tx('Account'), <Link key="c" href={`/app/accounting/accounts/${s.party_id}`} className="text-gold">{s.acc_parties?.code} · {s.acc_parties?.name}</Link>],
            [tx('Project'), s.projects ? `${s.projects.job_no} · ${s.projects.name}` : '—'],
            [tx('Issued'), s.issued_at ? fmtDateTime(s.issued_at) : '—'],
            [tx('Entry'), (js ?? []).length ? <span key="j" className="flex flex-wrap gap-2">{(js ?? []).map((j: any) => <Link key={j.id} href={`/app/accounting/entries/${j.id}`} className="code text-gold">{j.number}{j.kind === 'reversal' ? ` (${tx('reversal')})` : ''}</Link>)}</span> : '—'],
            ...(s.status === 'cancelled' ? [[tx('Cancelled'), `${fmtDateTime(s.cancelled_at)} · ${s.cancel_reason ?? ''}`] as [string, string]] : []),
          ]} />
          {P.sales && s.status === 'issued' && paid === 0 && (
            <form action={setSalesStatus} className="card grid gap-2 p-4">
              <p className="text-[13px] font-semibold">{tx('Cancel invoice')}</p>
              <p className="text-[12px] text-muted">{tx('Its entry is closed with a reversal dated today. An invoice with collections cannot be cancelled.')}</p>
              <input type="hidden" name="id" value={s.id} /><input type="hidden" name="to" value="cancelled" />
              <input name="reason" required className="input" placeholder={tx('Reason')} />
              <button className="btn-danger">{tx('Cancel record')}</button>
            </form>)}
        </aside>
      </div>
    </div>
  );
}
