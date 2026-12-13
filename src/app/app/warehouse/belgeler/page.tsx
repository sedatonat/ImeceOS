import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, StatusPill, StatusTabs, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { DOC } from '../meta';

/** stock_docs.status (0005): draft | waiting | approved | declined */
const ST: Record<string, [string, Tone]> = { draft: ['Taslak', 'muted'], waiting: ['Onay bekliyor', 'warn'], approved: ['Onaylı', 'ok'], declined: ['Reddedildi', 'danger'] };

/** Ambar belgeleri: durum sekmeleri + arama + tür çipleri (liste ekranı deseni, U-07). */
export default async function Belgeler({ searchParams }: { searchParams: { tur?: string; q?: string; durum?: string } }) {
  const { supabase } = await requireActive();
  const tur = searchParams.tur && DOC[searchParams.tur] ? searchParams.tur : undefined;
  const durum = searchParams.durum && (ST[searchParams.durum] || searchParams.durum === 'hepsi') ? searchParams.durum : 'hepsi';
  const qq = (searchParams.q ?? '').replace(/[%,()*\\]/g, '').trim();
  let q = supabase.from('stock_docs').select('*, w:warehouses!stock_docs_warehouse_id_fkey(code), tw:warehouses!stock_docs_to_warehouse_id_fkey(code), stock_moves(count)').order('created_at', { ascending: false }).limit(300);
  if (tur) q = q.eq('doc_type', tur);
  if (durum !== 'hepsi') q = q.eq('status', durum);
  if (qq) q = q.or(`number.ilike.%${qq}%,invoice_no.ilike.%${qq}%,delivery_note_no.ilike.%${qq}%,work_order.ilike.%${qq}%`);
  // Sekme sayıları: tür ve arama süzgeci geçerli, durum hariç.
  const counts = await Promise.all(Object.keys(ST).map(async (k) => {
    let c = supabase.from('stock_docs').select('id', { count: 'exact', head: true }).eq('status', k);
    if (tur) c = c.eq('doc_type', tur);
    if (qq) c = c.or(`number.ilike.%${qq}%,invoice_no.ilike.%${qq}%,delivery_note_no.ilike.%${qq}%,work_order.ilike.%${qq}%`);
    return [k, (await c).count ?? 0] as const;
  }));
  const n = Object.fromEntries(counts) as Record<string, number>;
  const { data: docs } = await q;
  const url = (p: { tur?: string; q?: string; durum?: string }) => {
    const s = new URLSearchParams();
    const v = { tur, q: qq || undefined, durum: durum === 'hepsi' ? undefined : durum, ...p };
    Object.entries(v).forEach(([k, x]) => { if (x) s.set(k, x); });
    return `/app/warehouse/belgeler${s.toString() ? `?${s}` : ''}`;
  };
  const chips = [
    ...(tur ? [{ label: <>Tür: {DOC[tur].label}</>, href: url({ tur: '' }) }] : []),
    ...(qq ? [{ label: <>Arama: “{qq}”</>, href: url({ q: '' }) }] : []),
  ];
  return (
    <div>
      <PageHead title="Ambar belgeleri" kicker={tur ? DOC[tur].label : 'Giriş · çıkış · zimmet · iade · transfer'}>
        <Link href={`/app/warehouse/new${tur ? `?tur=${tur}` : ''}`} className="btn-gold">+ Yeni {tur ? DOC[tur].label.toLocaleLowerCase('tr-TR') : 'belge'}</Link>
      </PageHead>
      <div className="space-y-3 p-4 sm:p-6">
        <StatusTabs cur={durum} href={(k) => url({ durum: k === 'hepsi' ? '' : k })}
          tabs={[{ k: 'hepsi', l: 'Hepsi' }, ...Object.entries(ST).map(([k, [l, tone]]) => ({ k, l, n: n[k], tone }))]} />
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex min-w-[16rem] flex-1 gap-2" role="search">
            {tur && <input type="hidden" name="tur" value={tur} />}
            {durum !== 'hepsi' && <input type="hidden" name="durum" value={durum} />}
            <input name="q" defaultValue={qq} placeholder="No, fatura, irsaliye, iş emri" aria-label="Belgelerde ara" className="input max-w-sm" />
            <button className="btn-ghost">Ara</button>
          </form>
          <div className="flex flex-wrap gap-1.5" aria-label="Belge türü">
            <Link href={url({ tur: '' })} aria-current={!tur ? 'page' : undefined} className={`rounded-full border px-3 py-1 text-[12px] ${!tur ? 'border-gold text-gold' : 'border-border text-muted hover:text-ink'}`}>Tüm türler</Link>
            {Object.entries(DOC).map(([k, v]) => <Link key={k} href={url({ tur: k })} aria-current={tur === k ? 'page' : undefined} className={`rounded-full border px-3 py-1 text-[12px] ${tur === k ? 'border-gold text-gold' : 'border-border text-muted hover:text-ink'}`}>{v.label}</Link>)}
          </div>
        </div>
        <FilterChips chips={chips} clear={chips.length ? url({ tur: '', q: '' }) : undefined} />
        <div className="card overflow-x-auto p-2">
          <table className="tbl"><thead><tr><th>No</th><th>Tür</th><th>Durum</th><th>Tarih</th><th>Ambar</th><th>Fatura / irsaliye</th><th>İş emri</th><th className="text-end">Satır</th></tr></thead>
            <tbody>{(docs ?? []).map((d: any) => (
              <tr key={d.id}>
                <td><Link href={`/app/warehouse/${d.id}`} className="font-mono text-gold">{d.number}</Link></td>
                <td>{DOC[d.doc_type]?.label}</td>
                <td><StatusPill s={d.status} label={ST[d.status]?.[0] ?? d.status} /></td>
                <td>{fmtDate(d.doc_date)}</td>
                <td>{d.w?.code}{d.tw ? ` → ${d.tw.code}` : ''}</td>
                <td className="text-[12px]">{[d.invoice_no, d.delivery_note_no].filter(Boolean).join(' / ') || '—'}</td>
                <td>{d.work_order ?? '—'}</td>
                <td className="text-end">{d.stock_moves?.[0]?.count ?? 0}</td>
              </tr>))}</tbody></table>
          {!docs?.length && <Empty compact title="Bu süzgeçte belge yok" text={durum !== 'hepsi' || tur || qq ? 'Sekmeyi “Hepsi” yapın ya da süzgeçleri temizleyin.' : 'İlk ambar belgesini açın.'} action={<Link href={`/app/warehouse/new${tur ? `?tur=${tur}` : ''}`} className="btn-gold">+ Yeni belge</Link>} />}
        </div>
      </div>
    </div>
  );
}
