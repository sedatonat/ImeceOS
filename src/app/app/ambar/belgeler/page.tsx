import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { DOC } from '../meta';

export default async function Belgeler({ searchParams }: { searchParams: { tur?: string; q?: string } }) {
  const { supabase } = await requireActive();
  let q = supabase.from('stock_docs').select('*, w:warehouses!stock_docs_warehouse_id_fkey(code), tw:warehouses!stock_docs_to_warehouse_id_fkey(code), stock_moves(count)').order('created_at', { ascending: false }).limit(300);
  if (searchParams.tur) q = q.eq('doc_type', searchParams.tur);
  if (searchParams.q) q = q.or(`number.ilike.%${searchParams.q}%,invoice_no.ilike.%${searchParams.q}%,delivery_note_no.ilike.%${searchParams.q}%,work_order.ilike.%${searchParams.q}%`);
  const { data: docs } = await q;
  return (
    <div>
      <PageHead title="Ambar belgeleri" kicker={searchParams.tur ? DOC[searchParams.tur]?.label : 'Tümü'}>
        {searchParams.tur && <Link href={`/app/ambar/yeni?tur=${searchParams.tur}`} className="btn-gold">+ Yeni {DOC[searchParams.tur]?.label}</Link>}
      </PageHead>
      <div className="p-4 sm:p-6">
        <div className="flex flex-wrap gap-1.5">
          <Link href="/app/ambar/belgeler" className={`rounded-full border px-3 py-1 text-[12px] ${!searchParams.tur ? 'border-gold text-gold' : 'border-border text-muted'}`}>Tümü</Link>
          {Object.entries(DOC).map(([k, v]) => <Link key={k} href={`/app/ambar/belgeler?tur=${k}`} className={`rounded-full border px-3 py-1 text-[12px] ${searchParams.tur === k ? 'border-gold text-gold' : 'border-border text-muted'}`}>{v.label}</Link>)}
        </div>
        <form className="mt-3 flex gap-2"><input type="hidden" name="tur" value={searchParams.tur ?? ''} /><input name="q" defaultValue={searchParams.q} placeholder="No, fatura, irsaliye, iş emri" className="input max-w-sm" /><button className="btn-ghost">Ara</button></form>
        <div className="card mt-3 overflow-x-auto p-2">
          <table className="tbl"><thead><tr><th>No</th><th>Tür</th><th>Tarih</th><th>Ambar</th><th>Fatura / irsaliye</th><th>İş emri</th><th className="text-end">Satır</th></tr></thead>
            <tbody>{(docs ?? []).map((d: any) => <tr key={d.id}><td><Link href={`/app/ambar/${d.id}`} className="font-mono text-gold">{d.number}</Link></td><td>{DOC[d.doc_type]?.label}</td><td>{fmtDate(d.doc_date)}</td><td>{d.w?.code}{d.tw ? ` → ${d.tw.code}` : ''}</td><td className="text-[12px]">{[d.invoice_no, d.delivery_note_no].filter(Boolean).join(' / ') || '—'}</td><td>{d.work_order ?? '—'}</td><td className="text-end">{d.stock_moves?.[0]?.count ?? 0}</td></tr>)}</tbody></table>
          {!docs?.length && <p className="p-3 text-sm text-muted">Belge yok.</p>}
        </div>
      </div>
    </div>
  );
}
