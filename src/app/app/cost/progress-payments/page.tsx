import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { CostNav } from '../nav';
import { createHakedis } from '../actions';

const HK_ST: Record<string, string> = { draft: 'Taslak', waiting: 'Onayda', approved: 'Onaylı', paid: 'Ödendi' };

export default async function Hakedisler() {
  const { supabase } = await requireActive();
  const [{ data: rows }, { data: pos }] = await Promise.all([
    supabase.from('hakedis').select('id, period_no, period_end, status, po(id, number, title, vendors(name))').order('created_at', { ascending: false }).limit(300),
    supabase.from('v_po').select('id, number, vendor_name, po_type, title').eq('status', 'approved').order('number'),
  ]);
  return (
    <div>
      <PageHead title="Hakedişler" kicker="Taşeron ve hizmet sözleşmeleri · kümülatif imalat · teminat kesintisi · avans mahsubu · fiyat farkı · KDV" />
      <CostNav at="/app/cost/progress-payments" />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <form action={createHakedis} className="card space-y-2 p-4">
          <p className="font-semibold">Yeni hakediş dönemi</p>
          <select name="po_id" required className="input"><option value="">Onaylı sözleşme / sipariş…</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.vendor_name} · {p.title}</option>)}</select>
          <label className="block text-[12px] text-muted">Dönem başı<DateField name="period_start" className="input mt-1" /></label>
          <label className="block text-[12px] text-muted">Dönem sonu *<DateField name="period_end" required defaultValue={new Date().toISOString().slice(0, 10)} className="input mt-1" /></label>
          <button className="btn-gold w-full">Oluştur</button>
          <p className="text-[12px] text-muted">Kalemler sözleşme kalemlerinden (SOV) gelir; önceki hakedişin kümülatif miktarları taşınır. Teminat oranı siparişteki “teminat %” alanından alınır.</p>
        </form>
        <section className="card overflow-x-auto p-3 lg:col-span-2">
          <table className="tbl"><thead><tr><th>Sözleşme</th><th>Firma</th><th>Başlık</th><th className="text-end">No</th><th>Dönem sonu</th><th>Durum</th></tr></thead>
            <tbody>{(rows ?? []).map((r: any) => <tr key={r.id}><td className="font-mono text-[12px]">{r.po?.number}</td><td>{r.po?.vendors?.name}</td><td>{r.po?.title}</td><td className="text-end"><Link href={`/app/cost/progress-payments/${r.id}`} className="text-gold">{r.period_no}</Link></td><td>{fmtDate(r.period_end)}</td><td>{HK_ST[r.status]}</td></tr>)}</tbody></table>
          {!rows?.length && <p className="p-3 text-sm text-muted">Hakediş yok.</p>}
        </section>
      </div>
    </div>
  );
}
