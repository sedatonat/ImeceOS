import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Bar, Empty, Pill, StatusPill, StatusTabs } from '@/components/ui';
import { Avatar } from '../tasks/ui';
import { requireActive } from '@/lib/session';
import { fmtNum, fmtDate } from '@/lib/format';
import { VTYPE, VSTATUS } from '@/lib/vendors';
import { rateFn } from '@/lib/cost';
import { syncDirectory } from './actions';

export const maxDuration = 60;
const PAGE = 100;

/** Tedarikçi ve taşeron listesi: tip ayrımı (4), durum (5), sipariş hacmi, RFQ davet/teklif/kazanma, puan. */
export default async function Vendors({ searchParams }: { searchParams: { q?: string; t?: string; s?: string; c?: string; p?: string; sync?: string } }) {
  const { supabase } = await requireActive();
  const rate = await rateFn(supabase);
  const page = Math.max(1, Number(searchParams.p) || 1);
  let q: any = supabase.from('vendors').select('*', { count: 'exact' }).order('status').order('name').range((page - 1) * PAGE, page * PAGE - 1);
  if (searchParams.t) q = q.eq('vendor_type', searchParams.t);
  q = searchParams.s ? q.eq('status', searchParams.s) : q.neq('status', 'merged');
  const term = searchParams.q?.replace(/[,()*]/g, ' ');
  if (term) q = q.or(['name', 'tax_no', 'brands', 'materials', 'contact_name', 'email', 'phone'].map((c) => `${c}.ilike.*${term}*`).join(','));
  if (searchParams.c) q = q.contains('category_codes', [searchParams.c.toUpperCase()]);
  const [{ data: vs, count }, { data: pos }, { data: rv }, { data: rt }, { count: mergeReq }] = await Promise.all([
    q, supabase.from('v_po').select('vendor_id, gross_total, currency, status, created_at'), supabase.from('rfq_vendors_r').select('vendor_id, status, quote_total, rfq_id'),
    supabase.from('vendor_ratings').select('vendor_id, score, created_at'), supabase.from('vendor_merges').select('id', { count: 'exact', head: true }).eq('status', 'requested'),
  ]);
  const { data: aw } = await supabase.from('po').select('vendor_id, rfq_id').not('rfq_id', 'is', null);
  const stat = (id: string) => {
    const p = (pos ?? []).filter((x) => x.vendor_id === id && ['approved', 'closed'].includes(x.status));
    const r = (rv ?? []).filter((x) => x.vendor_id === id);
    const sc = (rt ?? []).filter((x) => x.vendor_id === id);
    return { po: p.length, amt: p.reduce((a, x) => a + Number(x.gross_total) * rate(x.currency), 0), last: p.map((x) => x.created_at).sort().pop(), inv: r.length, quoted: r.filter((x) => x.quote_total !== null || x.status === 'quoted').length, won: (aw ?? []).filter((x) => x.vendor_id === id).length, score: sc.length ? sc.reduce((a, x) => a + Number(x.score), 0) / sc.length : null };
  };
  const total = count ?? 0;
  const link = (n: number) => { const u = new URLSearchParams(); Object.entries({ ...searchParams, sync: undefined, p: n > 1 ? String(n) : undefined }).forEach(([a, b]) => b && u.set(a, b)); return '?' + u.toString(); };
  const sync = searchParams.sync?.split('.').map(Number);
  return (
    <div>
      <PageHead title="Tedarikçi ve taşeron kartı" kicker="Tip ayrımı · durum ve gerekçe · mükerrer kontrolü · RFQ davet/teklif/kazanma · sipariş hacmi">
        <Link href="/app/tedarikciler/mukerrer" className="btn-ghost">Mükerrer kontrol{mergeReq ? ` · ${mergeReq} talep` : ''}</Link>
        <form action={syncDirectory}><button className="btn-ghost">TradeArtery’den eşitle</button></form>
        <Link href="/app/tedarikciler/yeni" className="btn-gold">+ Yeni tedarikçi</Link>
      </PageHead>
      <div className="space-y-3 p-4 sm:p-6">
        {sync && <p className="card px-4 py-2 text-sm">Eşitleme bitti: {sync[0]} yeni, {sync[1]} güncellendi{sync[2] ? `, ${sync[2]} okunamadı` : ''}{sync[3] ? `, ${sync[3]} sırada (yeniden eşitleyin)` : ''}.</p>}
        <StatusTabs cur={searchParams.t ?? ''} href={(k) => { const u = new URLSearchParams(); Object.entries({ ...searchParams, t: k || undefined }).forEach(([a, b]) => b && u.set(a, b)); return '?' + u.toString(); }}
          tabs={[{ k: '', l: 'Tümü', n: searchParams.t ? undefined : total }, ...VTYPE.map(([k, l]) => ({ k, l: String(l).split(' ')[0], n: searchParams.t === k ? total : undefined }))]} />
        <form className="flex flex-wrap items-center gap-2">
          {searchParams.t && <input type="hidden" name="t" value={searchParams.t} />}
          <span className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm"><Search size={15} className="text-muted" /><input name="q" defaultValue={searchParams.q} placeholder="Unvan, yetkili, e-posta, marka, malzeme" className="w-full bg-transparent py-2 text-sm outline-none" /></span>
          <select name="s" defaultValue={searchParams.s ?? ''} className="input !w-44"><option value="">Birleştirilmemiş</option>{VSTATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input name="c" defaultValue={searchParams.c} placeholder="Kategori kodu" className="input !w-36" />
          <button className="btn-ghost !py-2">Uygula</button>
          <span className="ms-auto text-[12px] text-muted">{total} firma</span>
        </form>
        <div className="card overflow-hidden">
          <div className="max-h-[calc(100vh-300px)] overflow-auto">
          <table className="tbl tbl-sticky min-w-full"><thead><tr><th>Firma</th><th>Kategoriler</th><th>RFQ başarısı</th><th className="text-end">PO</th><th className="text-end">PO tutarı (TRY)</th><th>Son PO</th><th className="text-end">Puan</th><th>Durum</th></tr></thead>
            <tbody>{(vs ?? []).map((v: any) => { const s = stat(v.id); const st = VSTATUS.find((x) => x[0] === v.status); const win = s.quoted ? Math.round((s.won / s.quoted) * 100) : null; return (
              <tr key={v.id}>
                <td><Link href={`/app/tedarikciler/${v.id}`} className="flex items-center gap-2.5"><Avatar name={v.name} /><span className="min-w-0"><span className="block max-w-[280px] truncate font-medium text-ink hover:text-gold">{v.name}</span><span className="block text-[11px] text-muted">{VTYPE.find((x) => x[0] === v.vendor_type)?.[1] ?? v.vendor_type}{[v.city, v.country].filter(Boolean).length ? ` · ${[v.city, v.country].filter(Boolean).join(', ')}` : ''}{v.tax_no ? ` · VKN ${v.tax_no}` : ''}</span></span></Link></td>
                <td><span className="flex max-w-[200px] flex-wrap gap-1">{(v.category_codes ?? []).slice(0, 4).map((c: string) => <span key={c} className="chip code">{c}</span>)}{(v.category_codes ?? []).length > 4 && <span className="chip">+{(v.category_codes ?? []).length - 4}</span>}</span></td>
                <td className="min-w-[150px]">{s.inv ? <span className="flex items-center gap-2"><span className="w-16"><Bar value={win ?? 0} tone={win !== null && win >= 30 ? 'ok' : 'gold'} /></span><span className="text-[11px] text-muted tabular-nums">{s.won}/{s.quoted} · {s.inv} davet</span></span> : <span className="text-[12px] text-muted/60">davet yok</span>}</td>
                <td className="num">{s.po || '—'}</td><td className="num code">{s.amt ? fmtNum(s.amt, 0) : '—'}</td><td className="text-[12px] text-muted">{s.last ? fmtDate(s.last) : '—'}</td>
                <td className="num">{s.score === null ? <span className="text-muted/60">—</span> : <Pill tone={s.score >= 4 ? 'ok' : s.score >= 3 ? 'gold' : 'warn'} dot={false}>{fmtNum(s.score, 1)}</Pill>}</td>
                <td title={v.status_reason ?? ''}><StatusPill s={v.status} label={st?.[1]} /></td></tr>); })}</tbody></table>
          {!vs?.length && <Empty title="Firma bulunamadı" text="Süzgeçleri değiştirin ya da yeni tedarikçi ekleyin." action={<Link href="/app/tedarikciler/yeni" className="btn-gold">+ Yeni tedarikçi</Link>} />}
          </div>
          {total > PAGE && <nav aria-label="Sayfalar" className="flex items-center justify-end gap-3 border-t border-border px-4 py-2 text-[12px]">
            {page > 1 && <Link href={link(page - 1)} className="text-gold">← Önceki</Link>}
            <span className="text-muted tabular-nums">{page} / {Math.ceil(total / PAGE)}</span>
            {page * PAGE < total && <Link href={link(page + 1)} className="text-gold">Sonraki →</Link>}
          </nav>}
        </div>
      </div>
    </div>
  );
}
