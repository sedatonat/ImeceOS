import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { BASIS, money, num, periodLabel, periodOf, today } from '@/lib/equipment';
import { Empty, Flash, Head, NotInstalled, lookups, pjName } from '../ui';
import { postCharges, runCharges } from '../actions';

export const dynamic = 'force-dynamic';

/**
 * İç kira (Viewpoint Vista "Equipment Revenue"): departman ekipmanı projeye kiralar, proje maliyetine WPS + maliyet kodu kırılımında yazılır.
 * Taslak hesaplanır, kontrol edilir, kesinleştirilir; kesinleşen dönem tekrar hesaplanmaz.
 */
export default async function Charges({ searchParams: sp }: { searchParams: { p?: string; pj?: string; by?: string; ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const per = sp.p ?? periodOf(today());
  const by = sp.by ?? 'project';
  const [ch, as, ps, dept] = await Promise.all([
    supabase.from('eq_charges').select('*').eq('period', per).limit(5000),
    supabase.from('eq_assets').select('id, code, name, class_code'),
    supabase.from('eq_charges').select('period, status, amount').limit(20000),
    supabase.rpc('eq_is_dept'),
  ]);
  const A = Object.fromEntries((as.data ?? []).map((a: any) => [a.id, a]));
  const rows = (ch.data ?? []).filter((c: any) => !sp.pj || c.project_id === sp.pj);
  const total = rows.reduce((s: number, c: any) => s + Number(c.amount), 0), fuel = rows.reduce((s: number, c: any) => s + Number(c.fuel_amount), 0);
  const draft = rows.filter((c: any) => c.status === 'DRAFT').length, posted = rows.length - draft;
  const periods = Array.from(new Set([per, periodOf(today()), ...(ps.data ?? []).map((x: any) => x.period)])).sort().reverse();
  const sum = (key: (c: any) => string) => {
    const m: Record<string, { k: string; amt: number; fuel: number; work: number; sb: number; n: number }> = {};
    for (const c of rows) { const k = key(c); const x = (m[k] ??= { k, amt: 0, fuel: 0, work: 0, sb: 0, n: 0 }); x.amt += Number(c.amount); x.fuel += Number(c.fuel_amount); x.work += c.basis === 'HOUR' ? Number(c.qty_work) : 0; x.sb += Number(c.qty_standby); x.n++; }
    return Object.values(m).sort((a, b) => b.amt - a.amt);
  };
  const groups = by === 'project' ? sum((c) => pjName(L.pj[c.project_id])) : by === 'wps' ? sum((c) => `${L.pj[c.project_id]?.job_no} · WPS ${c.wps_code ?? '—'}`) : by === 'cost' ? sum((c) => `${L.pj[c.project_id]?.job_no} · ${c.cost_code ?? '— maliyet kodu yok'}`) : sum((c) => L.cls[A[c.asset_id]?.class_code]?.name ?? '—');
  const noCode = rows.filter((c: any) => !c.cost_code).length;

  return (
    <div className="min-w-0">
      <Head kicker="iç kira" title={`İç kira · ${periodLabel(per)}`} sub="Saat esaslı: çalışma × saatlik + bekleme × bekleme ücreti (arıza yansımaz). Gün / ay esaslı: sahada geçen gün. Yakıt litre × ayar fiyatı aynı satıra eklenir. Kiralık ekipmanda oran = kira bedeli + ek oran.">
        <a href={`/api/equipment/export?kind=charges&p=${per}`} className="btn-ghost">CSV</a>
        {dept.data && <form action={runCharges}><input type="hidden" name="period" value={per} /><button className="btn-ghost">Dönemi hesapla</button></form>}
        {dept.data && draft > 0 && <form action={postCharges}><input type="hidden" name="period" value={per} /><button className="btn-gold">{draft} satırı kesinleştir</button></form>}
      </Head>
      <Flash sp={sp} />
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap gap-1.5">{periods.slice(0, 8).map((x) => <Link key={x} href={`?p=${x}&by=${by}`} className={x === per ? 'btn-gold !py-1.5' : 'btn-ghost !py-1.5'}>{periodLabel(x)}</Link>)}</div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="card p-4"><p className="kicker">Toplam</p><p className="mt-1 text-2xl font-semibold">{money(total)}</p><p className="text-[12px] text-muted">{rows.length} satır</p></div>
          <div className="card p-4"><p className="kicker">Yakıt dahil</p><p className="mt-1 text-2xl font-semibold">{money(fuel)}</p></div>
          <div className="card p-4"><p className="kicker">Durum</p><p className="mt-1 text-2xl font-semibold">{posted} / {rows.length}</p><p className="text-[12px] text-muted">kesin · {draft} taslak</p></div>
          <div className="card p-4"><p className="kicker">Maliyet kodu eksik</p><p className={`mt-1 text-2xl font-semibold ${noCode ? 'text-warn' : 'text-ok'}`}>{noCode}</p><p className="text-[12px] text-muted">tahsise maliyet kodu girin</p></div>
        </div>
        <div className="flex flex-wrap gap-1.5">{[['project', 'Projeye göre'], ['wps', 'WPS'], ['cost', 'Maliyet kodu'], ['class', 'Ekipman sınıfı']].map(([k, l]) => <Link key={k} href={`?p=${per}&by=${k}`} className={by === k ? 'btn-gold !py-1' : 'btn-ghost !py-1'}>{l}</Link>)}</div>
        {groups.length ? (
          <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
            <section className="card p-4"><table className="tbl text-[12px]"><thead><tr><th>Kırılım</th><th className="text-end">Satır</th><th className="text-end">Çalışma sa</th><th className="text-end">Bekleme sa</th><th className="text-end">Tutar</th></tr></thead>
              <tbody>{groups.map((g) => <tr key={g.k}><td>{g.k}</td><td className="text-end">{g.n}</td><td className="text-end">{num(g.work, 0)}</td><td className="text-end">{num(g.sb, 0)}</td><td className="text-end font-semibold">{money(g.amt)}</td></tr>)}</tbody></table></section>
            <section className="card overflow-x-auto p-4"><table className="tbl min-w-[720px] text-[12px]"><thead><tr><th>Ekipman</th><th>Proje</th><th>WPS · kod</th><th>Esas</th><th className="text-end">Miktar</th><th className="text-end">Oran</th><th className="text-end">Yakıt</th><th className="text-end">Tutar</th><th /></tr></thead>
              <tbody>{rows.sort((a: any, b: any) => Number(b.amount) - Number(a.amount)).map((c: any) => (
                <tr key={c.id}><td><Link className="font-mono text-gold" href={`/app/equipment/assets/${A[c.asset_id]?.code}?tab=cost`}>{A[c.asset_id]?.code}</Link></td><td>{L.pj[c.project_id]?.job_no}</td><td>{c.wps_code ?? '—'} · {c.cost_code ?? '—'}</td><td>{BASIS[c.basis]}</td>
                  <td className="text-end">{num(c.qty_work)}{Number(c.qty_standby) ? ` + ${num(c.qty_standby)} bkl` : ''}</td><td className="text-end">{money(c.rate, c.currency)}</td><td className="text-end">{money(c.fuel_amount, c.currency)}</td><td className="text-end font-semibold">{money(c.amount, c.currency)}</td>
                  <td>{c.status === 'POSTED' ? <span className="pill border-ok/50 text-ok">Kesin</span> : <span className="pill border-warn/60 text-warn">Taslak</span>}</td></tr>))}</tbody></table></section>
          </div>) : <Empty t={dept.data ? 'Bu dönem için satır yok. "Dönemi hesapla" ile kullanım kayıtlarından üretin.' : 'Bu dönem için iç kira satırı yok.'} />}
      </div>
    </div>
  );
}
