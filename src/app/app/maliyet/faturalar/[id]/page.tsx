import { numberInput } from '@/lib/number';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { StatusMark, Stat, StatGrid, SectionBar, MatchBadge, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { CostNav } from '../../nav';
import { saveInvoiceLine, setInvoiceStatus } from '../../actions';

const ST: Record<string, [string, string]> = { received: ['Alındı', 'text-muted'], matched: ['Eşleşti', 'text-ok'], exception: ['İstisna', 'text-danger'], approved: ['Onaylı', 'text-gold'], paid: ['Ödendi', 'text-ok'] };

export default async function Fatura({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const { data: inv } = await supabase.from('invoices').select('*, vendors(name), po(id, number, title)').eq('id', params.id).maybeSingle();
  if (!inv) notFound();
  const [{ data: lines }, { data: m }] = await Promise.all([supabase.from('invoice_lines').select('*').eq('invoice_id', inv.id), supabase.from('v_match').select('*').eq('po_id', inv.po_id ?? '').order('item_no')]);
  const locked = ['approved', 'paid'].includes(inv.status);
  return (
    <div>
      <PageHead title={`Fatura ${inv.invoice_no}`} back={{ href: '/app/maliyet/faturalar', label: 'Faturalar' }} status={inv.status ? <StatusMark s={inv.status} /> : undefined}
        meta={<><span className="font-medium text-ink">{(inv as any).vendors?.name ?? ''}</span>{(inv as any).po && <Link href={`/app/siparisler/${(inv as any).po.id}`} className="text-gold hover:underline">{(inv as any).po.number}</Link>}<span>{fmtDate(inv.invoice_date)}</span></>} />
      <CostNav at="/app/maliyet/faturalar" />
      <div className="space-y-4 p-4 sm:p-6">
        {(() => {
          const rows = (m ?? []).map((x) => { const l = (lines ?? []).find((y) => y.po_line_id === x.po_line_id); return { l, over: Number(x.invoiced_qty) > Number(x.received_qty) + 1e-6, price: !!l && Math.abs(Number(l.unit_price) - Number(x.po_price)) > Number(x.po_price) * 0.01 }; }).filter((r) => r.l);
          const gr: Tone = !rows.length ? 'muted' : rows.some((r) => r.over) ? 'danger' : 'ok', pr: Tone = !rows.length ? 'muted' : rows.some((r) => r.price) ? 'danger' : 'ok';
          return (
            <StatGrid cols={5}>
              <Stat label="3'lü eşleşme" value={<MatchBadge po={inv.po_id ? 'ok' : 'danger'} gr={gr} inv={pr} />} sub={!inv.po_id ? 'Siparişe bağlı değil' : !rows.length ? 'Henüz kalem yok' : gr === 'ok' && pr === 'ok' ? `${rows.length} kalem uygun` : `${rows.filter((r) => r.over || r.price).length} kalemde fark`} tone={gr === 'danger' || pr === 'danger' ? 'danger' : 'ok'} />
              <Stat label="Net" value={<span className="num">{fmtNum(inv.net_amount)}</span>} sub={inv.currency} />
              <Stat label="KDV" value={<span className="num">{fmtNum(inv.vat_amount)}</span>} />
              <Stat label="Brüt" value={<span className="num">{fmtNum(Number(inv.net_amount) + Number(inv.vat_amount))}</span>} sub={ST[inv.status]?.[0]} />
              <Stat label="Vade" value={fmtDate(inv.due_date)} sub={inv.paid_date ? `Ödendi ${fmtDate(inv.paid_date)}` : undefined} tone={inv.paid_date ? 'ok' : undefined} />
            </StatGrid>);
        })()}
        <div className="card flex flex-wrap items-end gap-2 p-3">
          {inv.status === 'matched' && <form action={setInvoiceStatus}><input type="hidden" name="id" value={inv.id} /><input type="hidden" name="to" value="approved" /><button className="btn-gold">Ödemeye onayla</button></form>}
          {inv.status === 'exception' && <form action={setInvoiceStatus} className="flex gap-2"><input type="hidden" name="id" value={inv.id} /><input type="hidden" name="to" value="approved" /><input name="reason" required placeholder="İstisna onay gerekçesi" className="input !w-72" /><button className="btn-gold">Gerekçeyle onayla</button></form>}
          {inv.status === 'approved' && <form action={setInvoiceStatus} className="flex gap-2"><input type="hidden" name="id" value={inv.id} /><input type="hidden" name="to" value="paid" /><DateField name="paid_date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /><button className="btn-gold">Ödendi işaretle</button></form>}
          {locked && <form action={setInvoiceStatus}><input type="hidden" name="id" value={inv.id} /><input type="hidden" name="to" value="received" /><button className="btn-ghost">Onayı geri al</button></form>}
          {inv.notes && <p className="text-[12px] text-muted">{inv.notes}</p>}
        </div>
        <div className="card overflow-hidden">
          <SectionBar title="3'lü eşleşme" sub="Sipariş (PO) · mal kabul (GR) · fatura (INV) — kalem kalem" n={(m ?? []).length} />
          <div className="overflow-x-auto p-2">
          <table className="tbl"><thead><tr><th>#</th><th>Kalem</th><th className="text-end">PO miktar</th><th className="text-end">PO fiyat</th><th className="text-end">Ambara giren</th><th className="text-end">Toplam faturalanan</th><th className="text-end">Bu fatura miktar</th><th className="text-end">Bu fatura fiyat</th><th>Kontrol</th><th></th></tr></thead>
            <tbody>{(m ?? []).map((x) => {
              const l = (lines ?? []).find((y) => y.po_line_id === x.po_line_id);
              const over = Number(x.invoiced_qty) > Number(x.received_qty) + 1e-6, price = l && Math.abs(Number(l.unit_price) - Number(x.po_price)) > Number(x.po_price) * 0.01;
              const fid = `il_${x.po_line_id}`;
              return (
                <tr key={x.po_line_id}><td>{x.item_no}</td><td>{x.description}</td><td className="text-end">{fmtNum(x.po_qty, 2)}</td><td className="text-end">{fmtNum(x.po_price, 2)}</td><td className="text-end">{fmtNum(x.received_qty, 2)}</td><td className={`text-end ${over ? 'text-danger' : ''}`}>{fmtNum(x.invoiced_qty, 2)}</td>
                  <td className="text-end"><input form={fid} name="qty" defaultValue={numberInput(l?.qty)} disabled={locked} className="input !w-24 !py-1 text-end" /></td>
                  <td className="text-end"><input form={fid} name="unit_price" defaultValue={l?.unit_price ?? x.po_price} disabled={locked} className={`input !w-28 !py-1 text-end ${price ? '!border-danger' : ''}`} /></td>
                  <td className="whitespace-nowrap text-[12px]">{!l ? <span className="text-muted">—</span> : <span className="flex items-center gap-2"><MatchBadge po="ok" gr={over ? 'danger' : 'ok'} inv={price ? 'danger' : 'ok'} /><span className={over || price ? 'text-danger' : 'text-ok'}>{over ? 'Teslimden fazla' : price ? 'Fiyat farkı' : 'Uygun'}</span></span>}</td>
                  <td>{!locked && <form id={fid} action={saveInvoiceLine}><input type="hidden" name="invoice_id" value={inv.id} />{l && <input type="hidden" name="id" value={l.id} />}<input type="hidden" name="po_line_id" value={x.po_line_id} /><input type="hidden" name="description" value={x.description ?? ''} /><button className="btn-ghost !py-1 text-[12px]">{l ? 'Güncelle' : 'Ekle'}</button></form>}</td></tr>);
            })}</tbody></table>
          <p className="p-2 text-[12px] text-muted">Miktarı 0 yapıp güncellemek kalemi faturadan çıkarır. Hizmet/taşeron sözleşmelerinde gerçekleşen, hakediş üzerinden izlenir.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
