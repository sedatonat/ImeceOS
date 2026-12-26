import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { MatchBadge, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtMoney } from '@/lib/format';
import { createInvoice } from '../actions';
import { tx, L } from '@/lib/tx';
import { todayIst } from '@/lib/day';

const INV_ST: Record<string, [string, string]> = L({ received: ['Received', 'text-muted'], matched: ['Matched', 'text-ok'], exception: ['Exception', 'text-danger'], approved: ['Approved', 'text-gold'], paid: ['Paid', 'text-ok'] });

export default async function Faturalar({ searchParams }: { searchParams: { s?: string; po?: string } }) {
  const { supabase } = await requireActive();
  let q: any = supabase.from('invoices').select('id, invoice_no, invoice_date, due_date, net_amount, vat_amount, currency, status, vendors(name), po(number)').order('invoice_date', { ascending: false }).limit(500);
  if (searchParams.s) q = q.eq('status', searchParams.s);
  const [{ data: rows }, { data: pos }, { data: open }] = await Promise.all([q, supabase.from('v_po').select('id, number, vendor_name').eq('status', 'approved').order('number'),
    supabase.from('v_match').select('po_id, received_qty, invoiced_qty').gt('received_qty', 0)]);
  // Goods are here and nobody has entered their invoice: these stand first in the list of orders.
  const due = new Set((open ?? []).filter((x) => Number(x.received_qty) > Number(x.invoiced_qty)).map((x) => x.po_id));
  const lists: [string, any[]][] = [[tx('Goods are here, the invoice is not'), (pos ?? []).filter((p) => due.has(p.id))], [tx('Other approved orders'), (pos ?? []).filter((p) => !due.has(p.id))]];
  const today = todayIst();
  return (
    <div>
      <PageHead title={tx('Vendor invoices')} kicker={tx('3-way match: order price × goods receipt × invoice · exception handling · approval · payment')} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <form action={createInvoice} className="card space-y-2 p-4">
          <p className="font-semibold">{tx('Record invoice')}</p>
          <select name="po_id" required defaultValue={(pos ?? []).some((p) => p.id === searchParams.po) ? searchParams.po : due.size === 1 ? Array.from(due)[0] : ''} key={searchParams.po} aria-label={tx('Order')} className="input"><option value="">{tx('Select an approved order…')}</option>
            {lists.map(([l, list]) => list.length > 0 && <optgroup key={l} label={l}>{list.map((p) => <option key={p.id} value={p.id}>{p.number} · {p.vendor_name}</option>)}</optgroup>)}</select>
          <input name="invoice_no" required placeholder={tx('Invoice no. *')} className="input" />
          <label className="block text-[12px] text-muted">{tx('Invoice date')}<DateField name="invoice_date" required defaultValue={today} className="input mt-1" /></label>
          <label className="block text-[12px] text-muted">{tx('Due date')}<DateField name="due_date" className="input mt-1" /><span className="mt-1 block">{tx('Left empty, it follows the supplier\'s days of credit.')}</span></label>
          <input name="notes" placeholder={tx('Note')} className="input" />
          <button className="btn-gold w-full">{tx('Save and match')}</button>
          <p className="text-[12px] text-muted">{tx('Lines are proposed from the quantity received but not yet invoiced, at the order price. If the quantity exceeds what was received or the price deviates by more than 1%, the invoice becomes “Exception”.')}</p>
        </form>
        <section className="card overflow-x-auto p-3 lg:col-span-2">
          <div className="mb-2 flex flex-wrap gap-1.5">{[['', tx('All')], ...Object.entries(INV_ST).map(([k, [l]]) => [k, l])].map(([k, l]) => <Link key={k} href={k ? `?s=${k}` : '?'} className={`rounded-lg border px-3 py-1 text-[12px] ${(searchParams.s ?? '') === k ? 'border-gold text-gold' : 'border-border text-muted'}`}>{l}</Link>)}</div>
          <table className="tbl"><thead><tr><th>{tx('Invoice')}</th><th>{tx('Vendor')}</th><th>PO</th><th>{tx('Date')}</th><th>{tx('Due date')}</th><th className="text-end">{tx('Net')}</th><th className="text-end">{tx('VAT')}</th><th>{tx('Curr.')}</th><th>{tx('Match')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{(rows ?? []).map((r: any) => <tr key={r.id}><td><Link href={`/app/cost/invoices/${r.id}`} className="text-gold">{r.invoice_no}</Link></td><td>{r.vendors?.name}</td><td className="font-mono text-[12px]">{r.po?.number}</td><td>{fmtDate(r.invoice_date)}</td><td className={r.status !== 'paid' && r.due_date && r.due_date < today ? 'text-danger' : ''}>{fmtDate(r.due_date)}</td><td className="text-end">{fmtMoney(r.net_amount)}</td><td className="text-end">{fmtMoney(r.vat_amount)}</td><td>{r.currency}</td><td>{r.status === 'received' ? <span className="text-[12px] text-muted">{tx('Pending')}</span> : <MatchBadge po={r.po ? 'ok' : 'danger'} gr={r.status === 'exception' ? 'danger' : 'ok'} inv={r.status === 'exception' ? 'danger' : 'ok'} />}</td><td><StatusPill s={r.status} label={INV_ST[r.status]?.[0] ?? r.status} /></td></tr>)}</tbody></table>
          {!rows?.length && <p className="p-3 text-sm text-muted">{tx('No invoices.')}</p>}
        </section>
      </div>
    </div>
  );
}
