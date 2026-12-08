import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { MatchBadge, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { CostNav } from '../nav';
import { createInvoice } from '../actions';

const INV_ST: Record<string, [string, string]> = { received: ['Alındı', 'text-muted'], matched: ['Eşleşti', 'text-ok'], exception: ['İstisna', 'text-danger'], approved: ['Onaylı', 'text-gold'], paid: ['Ödendi', 'text-ok'] };

export default async function Faturalar({ searchParams }: { searchParams: { s?: string } }) {
  const { supabase } = await requireActive();
  let q: any = supabase.from('invoices').select('id, invoice_no, invoice_date, due_date, net_amount, vat_amount, currency, status, vendors(name), po(number)').order('invoice_date', { ascending: false }).limit(500);
  if (searchParams.s) q = q.eq('status', searchParams.s);
  const [{ data: rows }, { data: pos }] = await Promise.all([q, supabase.from('v_po').select('id, number, vendor_name').eq('status', 'approved').order('number')]);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div>
      <PageHead title="Tedarikçi faturaları" kicker="3'lü eşleşme: sipariş fiyatı × ambar girişi × fatura · istisna yönetimi · onay · ödeme" />
      <CostNav at="/app/maliyet/faturalar" />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <form action={createInvoice} className="card space-y-2 p-4">
          <p className="font-semibold">Fatura kaydı</p>
          <select name="po_id" required className="input"><option value="">Onaylı sipariş seçin…</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.vendor_name}</option>)}</select>
          <input name="invoice_no" required placeholder="Fatura no *" className="input" />
          <label className="block text-[12px] text-muted">Fatura tarihi<DateField name="invoice_date" required defaultValue={today} className="input mt-1" /></label>
          <label className="block text-[12px] text-muted">Vade<DateField name="due_date" className="input mt-1" /></label>
          <input name="notes" placeholder="Not" className="input" />
          <button className="btn-gold w-full">Kaydet ve eşleştir</button>
          <p className="text-[12px] text-muted">Kalemler, ambara girmiş ama henüz faturalanmamış miktarla sipariş fiyatından önerilir. Miktar teslim alınanı aşarsa veya fiyat %1’den fazla saparsa fatura “İstisna” olur.</p>
        </form>
        <section className="card overflow-x-auto p-3 lg:col-span-2">
          <div className="mb-2 flex flex-wrap gap-1.5">{[['', 'Tümü'], ...Object.entries(INV_ST).map(([k, [l]]) => [k, l])].map(([k, l]) => <Link key={k} href={k ? `?s=${k}` : '?'} className={`rounded-full border px-3 py-1 text-[12px] ${(searchParams.s ?? '') === k ? 'border-gold text-gold' : 'border-border text-muted'}`}>{l}</Link>)}</div>
          <table className="tbl"><thead><tr><th>Fatura</th><th>Tedarikçi</th><th>PO</th><th>Tarih</th><th>Vade</th><th className="text-end">Net</th><th className="text-end">KDV</th><th>PB</th><th>Eşleşme</th><th>Durum</th></tr></thead>
            <tbody>{(rows ?? []).map((r: any) => <tr key={r.id}><td><Link href={`/app/maliyet/faturalar/${r.id}`} className="text-gold">{r.invoice_no}</Link></td><td>{r.vendors?.name}</td><td className="font-mono text-[12px]">{r.po?.number}</td><td>{fmtDate(r.invoice_date)}</td><td className={r.status !== 'paid' && r.due_date && r.due_date < today ? 'text-danger' : ''}>{fmtDate(r.due_date)}</td><td className="text-end">{fmtNum(r.net_amount)}</td><td className="text-end">{fmtNum(r.vat_amount)}</td><td>{r.currency}</td><td>{r.status === 'received' ? <span className="text-[12px] text-muted">Bekliyor</span> : <MatchBadge po={r.po ? 'ok' : 'danger'} gr={r.status === 'exception' ? 'danger' : 'ok'} inv={r.status === 'exception' ? 'danger' : 'ok'} />}</td><td><StatusPill s={r.status} label={INV_ST[r.status]?.[0] ?? r.status} /></td></tr>)}</tbody></table>
          {!rows?.length && <p className="p-3 text-sm text-muted">Fatura yok.</p>}
        </section>
      </div>
    </div>
  );
}
