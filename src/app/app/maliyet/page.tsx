import Link from 'next/link';
import { FileSignature, Receipt, Target, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { COST_TYPES, loadCost, resolveCur, loadProjects, rollup, totals, type Row } from '@/lib/finance';
import { CostNav, Help, N0, Nz, P0, ProjectBar } from './nav';

type Col = { k: keyof Row | 'cpct' | 'apct' | 'buy'; l: string; letter?: string; tip: string; strong?: boolean; tone?: (r: Row) => string };
const ALL: Col[] = [
  { k: 'ob', l: 'Orijinal bütçe', letter: 'A', tip: 'Bütçe satırlarındaki ilk tutar' },
  { k: 'bc', l: 'Bütçe değişikliği', letter: 'B', tip: 'Onaylı bütçe değişiklikleri (BCH): transfer, yedek akçe, kapsam' },
  { k: 'aco', l: 'Onaylı işveren değ.', letter: 'C', tip: 'Onaylı işveren değişikliklerinin (PCO) maliyet bütçesi' },
  { k: 'rb', l: 'Revize bütçe', letter: 'D', tip: 'A + B + C', strong: true },
  { k: 'pbc', l: 'Bekleyen bütçe değ.', letter: 'E', tip: 'Onay bekleyen BCH + işverene sunulmuş PCO bütçesi' },
  { k: 'pb', l: 'Öngörülen bütçe', letter: 'F', tip: 'D + E', strong: true },
  { k: 'com', l: 'Taahhüt', letter: 'G', tip: 'Onaylı sipariş ve sözleşme satırları + onaylı taahhüt değişiklikleri (CCO)' },
  { k: 'dc', l: 'Doğrudan maliyet', letter: 'H', tip: 'Sözleşmesiz onaylı maliyet: bordro, masraf, kasa, iç kira' },
  { k: 'pcc', l: 'Bekleyen maliyet değ.', letter: 'I', tip: 'Onay bekleyen sipariş + onay bekleyen CCO' },
  { k: 'pc', l: 'Öngörülen maliyet', letter: 'J', tip: 'G + H + I', strong: true },
  { k: 'act', l: 'Gerçekleşen', letter: 'K', tip: 'Onaylı fatura + son onaylı taşeron hakedişi (kümülatif) + onaylı doğrudan maliyet' },
  { k: 'ftc', l: 'Tamamlanmak için (FTC)', letter: 'L', tip: 'Tahmin yöntemine göre kalan maliyet (Tahmin sekmesi)' },
  { k: 'eac', l: 'EAC', letter: 'M', tip: 'J + L · tamamlanma maliyeti', strong: true },
  { k: 'over', l: 'Öngörülen fazla / eksik', letter: 'N', tip: 'F − M · negatif = aşım', strong: true, tone: (r) => (r.over < -0.5 ? 'text-danger' : r.over > 0.5 ? 'text-ok' : '') },
  { k: 'cpct', l: 'Taahhüt %', tip: 'G ÷ D' },
  { k: 'apct', l: 'Tamamlanma %', tip: 'K ÷ M (maliyet/maliyet)' },
];
const VIEWS: Record<string, { l: string; cols: Col['k'][] }> = {
  std: { l: 'Standart (Procore)', cols: ['ob', 'bc', 'aco', 'rb', 'pbc', 'pb', 'com', 'dc', 'pcc', 'pc', 'act', 'ftc', 'eac', 'over'] },
  ozet: { l: 'Özet', cols: ['rb', 'pc', 'cpct', 'act', 'apct', 'eac', 'over'] },
  buy: { l: 'Satın alma tasarrufu', cols: ['rb', 'com', 'cpct', 'buy', 'eac', 'over'] },
};

export default async function Maliyet({ searchParams }: { searchParams: { p?: string; d?: string; ct?: string; v?: string; pb?: string; kur?: string } }) {
  const { supabase } = await requireActive();
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const d = await loadCost(supabase, pid, searchParams.ct || null, C.cur);
  const rows = rollup(d, Math.max(1, Number(searchParams.d ?? 9)));
  const T = totals(rollup(d));
  const v = VIEWS[searchParams.v ?? 'std'] ? searchParams.v ?? 'std' : 'std';
  const cols: Col[] = VIEWS[v].cols.map((k) => k === 'buy' ? { k: 'buy', l: 'Satın alma tasarrufu', tip: 'D − G: bütçeden taahhüde kalan (alım tamamlanan işte kazanç)' } : ALL.find((c) => c.k === k)!);
  const val = (r: Row | typeof T, k: Col['k']) => k === 'cpct' ? (r.rb ? r.com / r.rb : null) : k === 'apct' ? (r.eac ? r.act / r.eac : null) : k === 'buy' ? r.rb - r.com : (r as any)[k] as number;
  const fmt = (k: Col['k'], x: number | null) => (k === 'cpct' || k === 'apct' ? P0(x) : Nz(x));
  const q = (extra: Record<string, string>) => `/app/maliyet?${new URLSearchParams({ p: pid, ...(searchParams.d ? { d: searchParams.d } : {}), ...(searchParams.ct ? { ct: searchParams.ct } : {}), ...(searchParams.pb ? { pb: searchParams.pb } : {}), v, ...extra })}`;
  return (
    <div>
      <PageHead title="Maliyet raporu" kicker={`WPS × orijinal → revize → öngörülen bütçe · taahhüt · gerçekleşen · FTC · EAC · fazla/eksik · ${d.cur}`}>
        <a href={`/app/maliyet/tahmin?p=${pid}`} className="btn-ghost">Tahmini güncelle</a>
        <a href={`/app/maliyet/degisiklik?p=${pid}`} className="btn-ghost">Değişiklikler</a>
      </PageHead>
      <CostNav at="/app/maliyet" p={pid} pb={C.pb} kur={C.kur} />
      <div className="space-y-4 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} keep={{ v }} cur={C}>
          <select name="d" defaultValue={searchParams.d ?? '9'} className="input !w-36"><option value="1">1. seviye</option><option value="2">2 seviye</option><option value="3">3 seviye</option><option value="9">Tüm seviyeler</option></select>
          <select name="ct" defaultValue={searchParams.ct ?? ''} className="input !w-40"><option value="">Tüm maliyet türleri</option>{COST_TYPES.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</select>
        </ProjectBar>
        {C.cur !== d.cur && <p className="card border-warn/40 p-3 text-[13px] text-warn">{C.cur} için kur girilmemiş; tutarlar TRY gösteriliyor. Tanımlar → Döviz kurları.</p>}
        <StatGrid cols={5}>
          <Stat label="Revize bütçe (D)" value={N0(T.rb)} icon={Wallet} sub={T.pbc ? `Bekleyen değişiklik ${N0(T.pbc)}` : `Orijinal ${N0(T.ob)}`} />
          <Stat label="Taahhüt (G)" value={N0(T.com)} icon={FileSignature} sub={T.rb ? `Bütçenin ${P0(T.com / T.rb)}'i` : undefined} bar={T.rb ? { v: T.com, max: T.rb, tone: T.com > T.rb ? 'danger' : 'gold' } : undefined} />
          <Stat label="Gerçekleşen (K)" value={N0(T.act)} icon={Receipt} sub={T.eac ? `Tamamlanma ${P0(T.act / T.eac)}` : undefined} bar={T.eac ? { v: T.act, max: T.eac, tone: 'info' } : undefined} />
          <Stat label="EAC (M)" value={N0(T.eac)} icon={Target} tone={T.eac > T.pb ? 'warn' : undefined} sub={`FTC ${N0(T.ftc)}`} />
          <Stat label="Öngörülen fazla / eksik (N)" value={N0(T.over)} icon={T.over < 0 ? TrendingDown : TrendingUp} tone={T.over < -0.5 ? 'danger' : 'ok'} sub={T.pb ? `${P0(T.over / T.pb)} öngörülen bütçeye göre` : undefined} />
        </StatGrid>

        {rows.length > 0 && (
          <Section title="WPS bazında bütçe kullanımı" sub="Koyu: gerçekleşen · açık: öngörülen maliyet · beyaz çizgi: öngörülen bütçe · kırmızı çizgi: bütçeyi aşan EAC" pad={false}>
            <div className="divide-y divide-border/60">{rows.filter((r) => r.depth === 0).slice(0, 16).map((r) => { const mx = Math.max(r.pb, r.eac, r.pc, 1); return (
              <Link key={r.code} href={`/app/maliyet/wps/${encodeURIComponent(r.code)}?p=${pid}`} className="grid grid-cols-[minmax(0,190px)_1fr_120px] items-center gap-3 px-4 py-2 text-[12px] hover:bg-surface-2/60">
                <span className="truncate"><span className="code text-gold">{r.code}</span> {r.name}</span>
                <span className="relative h-3.5 rounded bg-surface-2">
                  <span className="absolute inset-y-0 start-0 rounded bg-gold/30" style={{ width: `${(r.pc / mx) * 100}%` }} />
                  <span className="absolute inset-y-0 start-0 rounded bg-gold" style={{ width: `${(r.act / mx) * 100}%` }} />
                  <span className="absolute -inset-y-0.5 w-0.5 bg-ink" style={{ left: `${(r.pb / mx) * 100}%` }} title="Öngörülen bütçe" />
                  {r.eac > r.pb + 0.5 && <span className="absolute -inset-y-0.5 w-0.5 bg-danger" style={{ left: `${(r.eac / mx) * 100}%` }} title="EAC" />}
                </span>
                <span className={`text-end tabular-nums ${r.over < -0.5 ? 'text-danger' : 'text-muted'}`}>{N0(r.over)}</span>
              </Link>); })}</div>
          </Section>)}

        <div className="flex flex-wrap items-center gap-1">
          <span className="me-1 text-[12px] text-muted">Görünüm:</span>
          {Object.entries(VIEWS).map(([k, x]) => <Link key={k} href={q({ v: k })} className={`rounded-full border px-3 py-1 text-[12px] ${k === v ? 'border-gold bg-gold/10 text-ink' : 'border-border text-muted hover:text-ink'}`}>{x.l}</Link>)}
          <a href={`/app/maliyet/genel?p=${pid}`} className="ms-auto text-[12px] text-gold hover:underline">S-eğrisi ve WIP → Genel bakış</a>
        </div>
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th className="sticky start-0 z-10 bg-surface">WPS</th><th>Ad</th>{cols.map((c) => <th key={c.k} className="whitespace-nowrap text-end" title={c.tip}>{c.letter && <span className="me-1 font-mono text-[10px] text-gold">{c.letter}</span>}{c.l}</th>)}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.code} className={r.depth === 0 ? 'font-semibold' : ''}>
                <td className="sticky start-0 z-10 bg-surface font-mono text-[12px]" style={{ paddingLeft: 8 + r.depth * 14 }}><Link href={`/app/maliyet/wps/${encodeURIComponent(r.code)}?p=${pid}`} className="hover:text-gold">{r.code}</Link></td>
                <td className="whitespace-nowrap">{r.name}{r.method && r.method !== 'auto' && <span className="ms-1.5 rounded bg-surface-2 px-1 text-[10px] font-normal text-muted" title="Tahmin yöntemi">{r.method}</span>}</td>
                {cols.map((c) => <td key={c.k} className={`text-end tabular-nums ${c.strong ? 'bg-surface-2/40' : ''} ${c.tone?.(r) ?? ''}`}>{fmt(c.k, val(r, c.k))}</td>)}
              </tr>))}</tbody>
            {rows.length > 0 && <tfoot><tr className="border-t-2 border-border font-semibold"><td className="sticky start-0 bg-surface">Toplam</td><td />{cols.map((c) => <td key={c.k} className={`text-end tabular-nums ${c.k === 'over' && T.over < -0.5 ? 'text-danger' : ''}`}>{fmt(c.k, val(T as any, c.k))}</td>)}</tr></tfoot>}
          </table>
          {!rows.length && <Empty title="Bütçe ya da taahhüt yok" text="Bu proje için Bütçe sekmesinden WPS satırları girin." action={<a href={`/app/maliyet/butce?p=${pid}`} className="btn-gold">Bütçe gir</a>} />}
        </div>
        <Help>
          <p>Kolon zinciri Procore Standard Budget görünümünün WPS'e uyarlanmış halidir. Sözleşme tarafı (A–F) bütçenin ne olduğunu, harcama tarafı (G–M) paranın nereye bağlandığını gösterir; N ikisinin farkıdır.</p>
          <p><b>Gerçekleşen</b>: hakedişli sözleşmede son onaylı hakedişin kümülatif imalatı (faturası çift sayılmaz), diğerlerinde onaylı faturalar, artı onaylı doğrudan maliyet. Tutarlar seçilen para birimine (proje, firma raporlama ya da TRY) son kurla çevrilir (Tanımlar → Döviz kurları).</p>
          <p>WPS koduna tıklayınca o düğümün tüm kaynak kayıtları (bütçe satırı, BCH, PCO, sipariş, CCO, fatura, hakediş, doğrudan maliyet, tahmin) açılır.</p>
        </Help>
      </div>
    </div>
  );
}
