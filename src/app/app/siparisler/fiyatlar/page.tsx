import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';

/** Bir malzemeyi daha önce kimden, kaça aldık: verilmiş siparişlerin kalemlerinden okunur, ayrıca veri girilmez. */
export default async function PriceHistory({ searchParams }: { searchParams: { q?: string } }) {
  const { supabase } = await requireActive();
  const q = (searchParams.q ?? '').trim();
  const { data: sees } = await supabase.rpc('can_see_price');
  let rows: any[] = [];
  if (sees !== false) {
    let query = supabase.from('v_po_lines').select('id, po_id, po_number, po_status, vendor_name, description, stock_code, qty, unit, unit_price, currency')
      .eq('deleted', false).not('po_status', 'in', '(draft,waiting,cancelled,declined)').gt('unit_price', 0);
    // Virgül ve parantez süzgeç sözdizimini bozar; aramadan çıkarılır.
    const term = q.replace(/[,()%*\\]/g, ' ').trim();
    if (term) query = query.or(`description.ilike.%${term}%,stock_code.ilike.%${term}%,vendor_name.ilike.%${term}%`);
    const { data } = await query.limit(500);
    const ids = [...new Set((data ?? []).map((r) => r.po_id))];
    const { data: pos } = ids.length ? await supabase.from('po').select('id, created_at').in('id', ids) : { data: [] };
    const date = new Map((pos ?? []).map((p: any) => [p.id, p.created_at as string]));
    rows = (data ?? []).map((r) => ({ ...r, date: date.get(r.po_id) ?? '' })).sort((a, b) => b.date.localeCompare(a.date));
  }
  // Karşılaştırma yalnız aynı birim ve para biriminde anlamlı; arama tek bir gruba iniyorsa özet gösterilir.
  const groups = new Set(rows.map((r) => `${r.unit}|${r.currency}`));
  const low = q && groups.size === 1 ? rows.reduce((a, b) => (Number(b.unit_price) < Number(a.unit_price) ? b : a)) : null;
  const price = (r: any) => `${fmtNum(r.unit_price)} ${r.currency} / ${r.unit}`;

  return (
    <div>
      <PageHead title="Fiyat geçmişi" kicker="Procurement" />
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex gap-2"><input name="q" defaultValue={q} placeholder="Malzeme, stok kodu ya da tedarikçi ara" className="input max-w-sm" /><button className="btn-ghost">Ara</button></form>
        {sees === false ? <Empty title="Bu sayfa için fiyat yetkisi gerekir" /> : (
          <>
            {low && (
              <StatGrid cols={3}>
                <Stat label={`Son alış · ${rows[0].vendor_name ?? '—'}`} value={price(rows[0])} />
                <Stat label={`En düşük · ${low.vendor_name ?? '—'}`} value={price(low)} />
              </StatGrid>)}
            <div className="card overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Malzeme</th><th>Tedarikçi</th><th>Sipariş</th><th>Tarih</th><th className="num">Miktar</th><th className="num">Birim fiyat</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.description}</td><td>{r.vendor_name ?? '—'}</td>
                    <td><Link href={`/app/siparisler/${r.po_id}`} className="code text-gold hover:underline">{r.po_number}</Link></td>
                    <td>{fmtDate(r.date)}</td><td className="num">{fmtNum(r.qty)} {r.unit}</td><td className="num">{fmtNum(r.unit_price)} {r.currency}</td>
                  </tr>))}</tbody>
              </table>
              {!rows.length && <Empty compact title="Eşleşen alış yok" text="Yalnız onaylanmış siparişlerin kalemleri listelenir." />}
            </div>
          </>)}
      </div>
    </div>
  );
}
