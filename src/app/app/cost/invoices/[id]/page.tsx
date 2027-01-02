import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Empty, StatusMark, Stat, StatGrid, SectionBar, MatchBadge, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum, fmtMoney, amountInput } from '@/lib/format';
import { saveInvoiceLine, setInvoiceStatus } from '../../actions';
import PayDocs from '@/components/PayDocs';
import PayForm from '@/components/PayForm';
import { needsOther } from '@/lib/approval';
import { loadTills } from '@/lib/cash-desk-server';
import { payDocs } from '@/lib/payment-docs';
import { BILL_STATUS, type BillStatus } from '@/lib/rental-bills';
import { tx, L } from '@/lib/tx';

const ST: Record<string, [string, string]> = L({ received: ['Received', 'text-muted'], matched: ['Matched', 'text-ok'], exception: ['Exception', 'text-danger'], approved: ['Approved', 'text-gold'], paid: ['Paid', 'text-ok'] });

export default async function Fatura(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase, user } = await requireActive();
  const { data: inv } = await supabase.from('invoices').select('*, vendors(name), po(id, number, title)').eq('id', params.id).maybeSingle();
  if (!inv) notFound();
  const [{ data: lines }, { data: m }, { data: rent }, { data: back }] = await Promise.all([supabase.from('invoice_lines').select('*').eq('invoice_id', inv.id), inv.po_id ? supabase.from('v_match').select('*').eq('po_id', inv.po_id).order('item_no') : { data: [] as any[] },
    inv.po_id ? { data: null } : supabase.from('eq_rental_bills').select('id, period, status').eq('invoice_id', inv.id).maybeSingle(),
    Number(inv.net_amount) < 0 ? supabase.from('po_returns').select('doc_id, stock_docs(number)').eq('credit_id', inv.id).maybeSingle() : { data: null }]);
  const check = rent ? `/app/equipment/rental-invoices?m=${rent.period}&id=${rent.id}` : '';
  const locked = ['approved', 'paid'].includes(inv.status);
  const [docs, own, { data: pay }, cash] = await Promise.all([
    inv.status === 'paid' ? null : payDocs(supabase, [inv]),
    needsOther(supabase, user.id, [['matched', 'exception'].includes(inv.status) ? inv.created_by : null], 'maliyet.invoices.decide'),
    locked ? supabase.from('v_payables').select('paid, open_amount').eq('id', inv.id).maybeSingle() : { data: null },
    inv.status === 'approved' ? loadTills(supabase) : [],
  ]);
  return (
    <div>
      <PageHead title={tx('Invoice {invoice_no}', { invoice_no: inv.invoice_no })} back={{ href: '/app/cost/invoices', label: tx('Invoices') }} status={inv.status ? <StatusMark s={inv.status} label={ST[inv.status]?.[0]} /> : undefined}
        meta={<><span className="font-medium text-ink">{(inv as any).vendors?.name ?? ''}</span>{(inv as any).po && <Link href={`/app/orders/${(inv as any).po.id}`} className="text-gold hover:underline">{(inv as any).po.number}</Link>}<span>{fmtDate(inv.invoice_date)}</span></>} />
      <div className="space-y-4 p-4 sm:p-6">
        {(() => {
          const rows = (m ?? []).map((x) => { const l = (lines ?? []).find((y) => y.po_line_id === x.po_line_id); return { l, over: Number(x.invoiced_qty) > Number(x.received_qty) + 1e-6, price: !!l && Math.abs(Number(l.unit_price) - Number(x.po_price)) > Number(x.po_price) * 0.01 }; }).filter((r) => r.l);
          const gr: Tone = !rows.length ? 'muted' : rows.some((r) => r.over) ? 'danger' : 'ok', pr: Tone = !rows.length ? 'muted' : rows.some((r) => r.price) ? 'danger' : 'ok';
          return (
            <StatGrid cols={5}>
              {rent ? <Stat label={tx('Rental invoice check')} value={<span className="text-[17px]">{BILL_STATUS[rent.status as BillStatus]}</span>} tone={rent.status === 'objected' ? 'warn' : rent.status === 'agreed' ? 'ok' : undefined} sub={tx('against our daily machine slips')} href={check} /> : <Stat label={tx('3-way match')} value={<MatchBadge po={inv.po_id ? 'ok' : 'danger'} gr={gr} inv={pr} />} sub={!inv.po_id ? tx('Not linked to an order') : !rows.length ? tx('No lines yet') : gr === 'ok' && pr === 'ok' ? tx('{length} lines OK', { length: rows.length }) : tx('{length} lines differ', { length: rows.filter((r) => r.over || r.price).length })} tone={gr === 'danger' || pr === 'danger' ? 'danger' : 'ok'} />}
              <Stat label={tx('Net')} value={<span className="num">{fmtMoney(inv.net_amount)}</span>} sub={inv.currency} />
              <Stat label={tx('VAT')} value={<span className="num">{fmtMoney(inv.vat_amount)}</span>} />
              <Stat label={tx('Gross')} value={<span className="num">{fmtMoney(Number(inv.net_amount) + Number(inv.vat_amount))}</span>} sub={ST[inv.status]?.[0]} />
              <Stat label={tx('Due date')} value={fmtDate(inv.due_date)} sub={Number(pay?.paid) && inv.status === 'approved' ? tx('{a} already paid', { a: fmtMoney(pay!.paid) }) : inv.paid_date ? tx('Paid {paid_date}', { paid_date: fmtDate(inv.paid_date) }) : undefined} tone={inv.paid_date ? 'ok' : undefined} />
            </StatGrid>);
        })()}
        {docs && <PayDocs docs={docs.of(inv.vendor_id, inv.project_id)} vendorId={inv.vendor_id} error={docs.error} />}
        {back && <p className="card px-4 py-3 text-[13px]">{tx('Credit note for goods that went back with the slip {n}.', { n: (back as any).stock_docs?.number ?? '' })} <Link href={`/app/procurement/returns?id=${(back as any).doc_id}`} className="text-gold hover:underline">{tx('Follow the return')}</Link></p>}
        {(inv.status !== 'paid' && inv.status !== 'received' || inv.notes || (locked && !Number(pay?.paid))) && <div className="card flex flex-wrap items-end gap-2 p-3">
          {own && <p className="text-[13px] text-muted">{tx('You entered this invoice, so somebody else approves it.')}</p>}
          {inv.status === 'matched' && !own && <form action={setInvoiceStatus}><input type="hidden" name="id" value={inv.id} /><input type="hidden" name="to" value="approved" /><button className="btn-gold">{tx('Approve for payment')}</button></form>}
          {inv.status === 'exception' && !own && <form action={setInvoiceStatus} className="flex gap-2"><input type="hidden" name="id" value={inv.id} /><input type="hidden" name="to" value="approved" /><input name="reason" required placeholder={tx('Exception approval reason')} className="input !w-72" /><button className="btn-gold">{tx('Approve with reason')}</button></form>}
          {inv.status === 'approved' && pay && <div className="w-full"><PayForm kind="invoice" id={inv.id} open={Number(pay.open_amount)} currency={inv.currency} cash={cash} main /></div>}
          {locked && !Number(pay?.paid) && <form action={setInvoiceStatus}><input type="hidden" name="id" value={inv.id} /><input type="hidden" name="to" value="received" /><button className="btn-ghost">{tx('Revoke approval')}</button></form>}
          {inv.notes && <p className="text-[12px] text-muted">{inv.notes}</p>}
        </div>}
        {!inv.po_id && <div className="card"><Empty compact title={rent ? tx('Checked against the daily machine slips, not against an order') : tx('Not linked to an order')} text={rent ? undefined : tx('There are no lines to compare; the amount stays as entered.')} action={rent ? <Link href={check} className="btn-ghost">{tx('Rental invoice check')}</Link> : undefined} /></div>}
        {inv.po_id && <div className="card overflow-hidden">
          <SectionBar title={tx('3-way match')} sub={tx('Order (PO) · goods receipt (GR) · invoice (INV) — line by line')} n={(m ?? []).length} />
          <div className="overflow-x-auto p-2">
          <table className="tbl"><thead><tr><th>#</th><th>{tx('Item')}</th><th className="text-end">{tx('PO qty')}</th><th className="text-end">{tx('PO price')}</th><th className="text-end">{tx('Received into warehouse')}</th><th className="text-end">{tx('Total invoiced')}</th><th className="text-end">{tx('This invoice qty')}</th><th className="text-end">{tx('This invoice price')}</th><th>{tx('Check')}</th><th></th></tr></thead>
            <tbody>{(m ?? []).map((x) => {
              const l = (lines ?? []).find((y) => y.po_line_id === x.po_line_id);
              const over = Number(x.invoiced_qty) > Number(x.received_qty) + 1e-6, price = l && Math.abs(Number(l.unit_price) - Number(x.po_price)) > Number(x.po_price) * 0.01;
              const fid = `il_${x.po_line_id}`;
              return (
                <tr key={x.po_line_id}><td>{x.item_no}</td><td>{x.description}</td><td className="text-end">{fmtNum(x.po_qty, 2)}</td><td className="text-end">{fmtMoney(x.po_price)}</td><td className="text-end">{fmtNum(x.received_qty, 2)}</td><td className={`text-end ${over ? 'text-danger' : ''}`}>{fmtNum(x.invoiced_qty, 2)}</td>
                  <td className="text-end">{locked ? (l ? fmtNum(l.qty, 2) : '—') : <input inputMode="decimal" form={fid} name="qty" defaultValue={amountInput(l?.qty, 6)} className="input !w-24 !py-1 text-end" />}</td>
                  <td className="text-end">{locked ? <span className={price ? 'text-danger' : ''}>{l ? fmtMoney(l.unit_price) : '—'}</span> : <input inputMode="decimal" form={fid} name="unit_price" defaultValue={amountInput(l?.unit_price ?? x.po_price, 6)} className={`input !w-28 !py-1 text-end ${price ? '!border-danger' : ''}`} />}</td>
                  <td className="whitespace-nowrap text-[12px]">{!l ? <span className="text-muted">—</span> : <span className="flex items-center gap-2"><MatchBadge po="ok" gr={over ? 'danger' : 'ok'} inv={price ? 'danger' : 'ok'} /><span className={over || price ? 'text-danger' : 'text-ok'}>{over ? tx('Exceeds delivery') : price ? tx('Price escalation') : tx('Compliant')}</span></span>}</td>
                  <td>{!locked && <form id={fid} action={saveInvoiceLine}><input type="hidden" name="invoice_id" value={inv.id} />{l && <input type="hidden" name="id" value={l.id} />}<input type="hidden" name="po_line_id" value={x.po_line_id} /><input type="hidden" name="description" value={x.description ?? ''} /><button className="btn-ghost !py-1 text-[12px]">{l ? tx('Update') : tx('Add')}</button></form>}</td></tr>);
            })}</tbody></table>
          {!locked && <p className="p-2 text-[12px] text-muted">{tx('Setting the quantity to 0 and updating removes the line from the invoice. For service/subcontract contracts, actuals are tracked via progress payments.')}</p>}
          </div>
        </div>}
      </div>
    </div>
  );
}
