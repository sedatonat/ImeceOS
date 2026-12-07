import Link from 'next/link';
import { AlertTriangle, Banknote, FilePlus2, Gauge, HandCoins, Receipt, Scale, Target, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { ActionRow, Empty, More, QuickAction, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fxHistory, loadCost, loadProjects, resolveCur, loadRevenue, monthLabel, rollup, sCurve, thisMonth, totals, wip } from '@/lib/finance';
import { CostNav, N0, P0, ProjectBar } from '../nav';

/** Maliyet & Finans ana sayfası (U-05, U-10): sizi bekleyenler, göstergeler, S-eğrisi, WIP, en çok aşan WPS, EAC trendi. */
export default async function Genel({ searchParams }: { searchParams: { p?: string; pb?: string; kur?: string } }) {
  const { supabase } = await requireActive();
  const { projects, pid, project } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const [d, rev] = await Promise.all([loadCost(supabase, pid, null, C.cur), loadRevenue(supabase, pid, C.cur)]);
  const all = rollup(d); const T = totals(all); const w = wip(T, rev);
  const curve = sCurve(d);
  const leaves = all.filter((r) => d.leaf[r.code]);
  const worst = [...leaves].sort((a, b) => a.over - b.over).filter((r) => r.over < -0.5).slice(0, 6);
  const P = (q: any) => q.then((x: any) => x.count ?? 0);
  const poIds = Array.from(new Set(d.poLines.map((l: any) => l.po_id)));
  const [bch, pco, cco, dcP, ceOpen, invExc, hkW, ipaD, snaps, per] = await Promise.all([
    P(supabase.from('fin_budget_changes').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'pending')),
    P(supabase.from('fin_prime_cos').select('id', { count: 'exact', head: true }).eq('project_id', pid).in('status', ['submitted', 'pending'])),
    P(supabase.from('fin_commitment_cos').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'pending')),
    P(supabase.from('fin_direct_costs').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'pending')),
    P(supabase.from('fin_change_events').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'open')),
    P(supabase.from('invoices').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'exception')),
    poIds.length ? P(supabase.from('hakedis').select('id', { count: 'exact', head: true }).in('po_id', poIds).eq('status', 'waiting')) : Promise.resolve(0),
    P(supabase.from('fin_client_billings').select('id, fin_prime_contracts!inner(project_id)', { count: 'exact', head: true }).eq('fin_prime_contracts.project_id', pid).in('status', ['draft', 'submitted'])),
    supabase.from('fin_forecast_snapshots').select('period, eac, revised_budget').eq('project_id', pid).order('period'),
    supabase.from('fin_periods').select('period, status').eq('project_id', pid).eq('status', 'closed').order('period', { ascending: false }).limit(1),
  ]);
  const lastClosed = per.data?.[0]?.period;
  const prevMonth = (() => { const [y, m] = thisMonth().split('-').map(Number); const dd = new Date(Date.UTC(y, m - 2, 1)); return dd.toISOString().slice(0, 7); })();
  const closeDue = !lastClosed || lastClosed < prevMonth;
  const q = `?p=${pid}`;
  const waits = [
    { n: bch, t: 'Onay bekleyen bütçe değişikliği', h: `/app/maliyet/butce${q}&sekme=degisiklik`, tone: 'warn' as const },
    { n: cco, t: 'Onay bekleyen taahhüt değişikliği (CCO)', h: `/app/maliyet/sozlesmeler${q}&sekme=taahhut`, tone: 'warn' as const },
    { n: pco, t: 'İşverende bekleyen değişiklik (PCO)', h: `/app/maliyet/sozlesmeler${q}`, tone: 'gold' as const },
    { n: dcP, t: 'Onay bekleyen doğrudan maliyet', h: `/app/maliyet/dogrudan${q}&durum=pending`, tone: 'warn' as const },
    { n: invExc, t: 'İstisnalı fatura (3\'lü eşleşme tutmadı)', h: `/app/maliyet/faturalar`, tone: 'danger' as const },
    { n: hkW, t: 'Onay bekleyen taşeron hakedişi', h: `/app/maliyet/hakedis`, tone: 'warn' as const },
    { n: ipaD, t: 'Sonuçlanmamış işveren hakedişi', h: `/app/maliyet/isveren-hakedis${q}`, tone: 'gold' as const },
    { n: ceOpen, t: 'Açık değişiklik olayı', h: `/app/maliyet/degisiklik${q}`, tone: 'gold' as const },
    { n: closeDue ? 1 : 0, t: `Dönem kapanışı (CVR) bekliyor · son kapalı: ${lastClosed ?? 'yok'}`, h: `/app/maliyet/cvr${q}&period=${prevMonth}`, tone: 'danger' as const },
  ].filter((x) => x.n > 0);

  // S-eğrisi (SVG, sunucuda çizilir)
  const W = 760, H = 220, pad = 34;
  const max = Math.max(1, ...curve.map((c) => Math.max(c.base, c.forecast, c.actual ?? 0)));
  const x = (i: number) => pad + (i * (W - pad * 2)) / Math.max(curve.length - 1, 1);
  const y = (v: number) => H - pad + 6 - (v / max) * (H - pad * 1.4);
  const path = (vals: (number | null)[]) => vals.map((v, i) => (v === null ? '' : `${i && vals[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join('');
  const nowIdx = curve.findIndex((c) => c.m === thisMonth());
  const fxh = await fxHistory(supabase, C.cur, C.fxMode);
  const snapVals = (snaps.data ?? []).map((s) => fxh.at(Number(s.eac), s.period));

  return (
    <div>
      <PageHead title="Maliyet & Finans" kicker={project ? `${project.job_no} · ${project.name} · ${d.cur}` : 'Proje seçin'}>
        <a href={`/app/maliyet/degisiklik${q}&yeni=1`} className="btn-ghost">Değişiklik olayı</a>
        <a href={`/app/maliyet/cvr${q}`} className="btn-ghost">Dönem kapanışı</a>
        <a href={`/app/maliyet${q}`} className="btn-gold">Maliyet raporu</a>
      </PageHead>
      <CostNav at="/app/maliyet/genel" p={pid} pb={C.pb} kur={C.kur} />
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} cur={C} />
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-5">
            <StatGrid cols={4}>
              <Stat label="Revize bütçe" value={N0(T.rb)} icon={Wallet} sub={`Orijinal ${N0(T.ob)} · değişiklik ${N0(T.bc + T.aco)}`} href={`/app/maliyet/butce${q}`} />
              <Stat label="EAC (tamamlanınca)" value={N0(T.eac)} icon={Target} tone={T.eac > T.pb ? 'warn' : undefined} sub={snapVals.length > 1 ? `Önceki döneme göre ${N0(T.eac - snapVals[snapVals.length - 1])}` : `FTC ${N0(T.ftc)}`} spark={snapVals.length > 1 ? snapVals.slice(-8) : undefined} href={`/app/maliyet/tahmin${q}`} />
              <Stat label="Öngörülen fazla / eksik" value={N0(T.over)} icon={T.over < 0 ? TrendingDown : TrendingUp} tone={T.over < -0.5 ? 'danger' : 'ok'} sub={`${worst.length} WPS bütçeyi aşıyor`} href={`/app/maliyet${q}`} />
              <Stat label="Tamamlanma (maliyet)" value={P0(w.pct)} icon={Gauge} ring={Math.round(w.pct * 100)} sub={`Gerçekleşen ${N0(T.act)}`} />
            </StatGrid>
            <StatGrid cols={4}>
              <Stat label="Revize sözleşme (hasılat)" value={N0(rev.revised)} icon={HandCoins} sub={rev.pendingCo ? `Bekleyen PCO ${N0(rev.pendingCo)}` : `Orijinal ${N0(rev.original)}`} href={`/app/maliyet/sozlesmeler${q}`} />
              <Stat label="Öngörülen marj" value={N0(w.margin)} icon={Scale} tone={w.margin < 0 ? 'danger' : 'ok'} sub={rev.revised ? `${P0(w.marginPct)} · sözleşme − EAC` : 'İşveren sözleşmesi tanımlı değil'} />
              <Stat label={w.overUnder >= 0 ? 'Fazla faturalama' : 'Eksik faturalama'} value={N0(Math.abs(w.overUnder))} icon={Receipt} tone={w.overUnder < 0 ? 'warn' : 'info'} sub={`Onaylı hakediş ${N0(rev.billed)} · kazanılmış ${N0(w.earned)}`} href={`/app/maliyet/isveren-hakedis${q}`} />
              <Stat label="Tahsilat" value={N0(rev.received)} icon={Banknote} sub={`Alacak ${N0(Math.max(rev.billed - rev.received, 0))}`} href={`/app/maliyet/nakit${q}`} />
            </StatGrid>

            <Section title="S-eğrisi · kümülatif maliyet" sub="Baz: revize bütçenin plan dağılımı · gerçekleşen · tahmin: gerçekleşen + FTC dağılımı (Tahmin sekmesindeki eğri ve tarihlerle)" action={<More href={`/app/maliyet/tahmin${q}`}>Tahmin</More>}>
              {curve.length > 1 ? (
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="S-eğrisi">
                  {[0, 0.25, 0.5, 0.75, 1].map((f) => <g key={f}><line x1={pad} x2={W - pad} y1={y(max * f)} y2={y(max * f)} className="stroke-border" strokeDasharray="2 4" /><text x={4} y={y(max * f) + 3} className="fill-muted text-[9px]">{N0((max * f) / 1e6)}M</text></g>)}
                  {nowIdx >= 0 && <line x1={x(nowIdx)} x2={x(nowIdx)} y1={pad / 2} y2={H - pad + 6} className="stroke-muted" strokeDasharray="3 3" />}
                  <path d={path(curve.map((c) => c.base))} fill="none" className="stroke-muted" strokeWidth={1.5} strokeDasharray="5 4" />
                  <path d={path(curve.map((c) => c.forecast))} fill="none" className="stroke-gold" strokeWidth={1.5} strokeOpacity={0.55} />
                  <path d={path(curve.map((c) => c.actual))} fill="none" className="stroke-gold" strokeWidth={2.5} />
                  {curve.map((c, i) => (i % Math.ceil(curve.length / 12) === 0 ? <text key={c.m} x={x(i)} y={H - 6} textAnchor="middle" className="fill-muted text-[9px]">{monthLabel(c.m)}</text> : null))}
                </svg>) : <Empty compact title="Eğri için veri yok" />}
              <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-muted">
                <span><span className="me-1 inline-block h-0.5 w-4 border-t border-dashed border-muted align-middle" />Baz (plan)</span>
                <span><span className="me-1 inline-block h-1 w-4 rounded bg-gold align-middle" />Gerçekleşen</span>
                <span><span className="me-1 inline-block h-0.5 w-4 bg-gold/60 align-middle" />Tahmin</span>
                <span className="ms-auto">Bugün: {monthLabel(thisMonth())}</span>
              </div>
            </Section>

            <Section title="Bütçeyi en çok aşan WPS" sub="Öngörülen bütçe − EAC · negatif = aşım" pad={false} action={<More href={`/app/maliyet${q}`}>Rapor</More>}>
              {worst.length ? <table className="tbl min-w-full"><thead><tr><th>WPS</th><th>Ad</th><th className="text-end">Öngörülen bütçe</th><th className="text-end">EAC</th><th className="text-end">Fazla / eksik</th><th>Yöntem</th></tr></thead>
                <tbody>{worst.map((r) => <tr key={r.code}><td className="code"><Link href={`/app/maliyet/wps/${encodeURIComponent(r.code)}${q}`} className="text-gold hover:underline">{r.code}</Link></td><td>{r.name}</td><td className="text-end tabular-nums">{N0(r.pb)}</td><td className="text-end tabular-nums">{N0(r.eac)}</td><td className="text-end tabular-nums text-danger">{N0(r.over)}</td><td className="text-[12px] text-muted">{r.method ?? 'auto'}</td></tr>)}</tbody></table>
                : <Empty compact title="Aşan WPS yok" text="Tüm WPS düğümlerinde EAC öngörülen bütçenin içinde." />}
            </Section>
          </div>

          <aside className="space-y-5">
            <Section title="Sizi bekleyenler" sub="Onay, sonuçlandırma ve dönem işleri" pad={false}>
              <div className="p-1.5">{waits.length ? waits.map((a) => <ActionRow key={a.t} href={a.h} title={a.t} n={a.n} tone={a.tone} />) : <Empty compact title="Bekleyen iş yok" text="Bu projede onay ya da kapanış bekleyen kayıt yok." />}</div>
            </Section>
            <Section title="Hızlı işlemler">
              <div className="grid gap-2">
                <QuickAction href={`/app/maliyet/degisiklik${q}&yeni=1`} icon={AlertTriangle} label="Değişiklik olayı aç" sub="RFI, saha talimatı, NCR, işveren isteği" />
                <QuickAction href={`/app/maliyet/butce${q}&sekme=degisiklik`} icon={FilePlus2} label="Bütçe değişikliği" sub="Transfer, yedek akçe kullanımı" />
                <QuickAction href={`/app/maliyet/dogrudan${q}`} icon={Receipt} label="Doğrudan maliyet gir" sub="Bordro, masraf, kasa, iç kira" />
                <QuickAction href={`/app/maliyet/isveren-hakedis${q}`} icon={HandCoins} label="İşveren hakedişi" sub="Hakediş planına göre kümülatif %" tone="info" />
              </div>
            </Section>
            <Section title="EAC trendi" sub={`Aylık tahmin anlık görüntüleri · ${fxh.note}`} pad={false}>
              {snaps.data?.length ? <table className="tbl min-w-full"><thead><tr><th>Dönem</th><th className="text-end">Revize bütçe</th><th className="text-end">EAC</th><th className="text-end">Fark</th></tr></thead>
                <tbody>{snaps.data.slice(-6).reverse().map((s) => <tr key={s.period}><td className="font-mono text-[12px]">{s.period}</td><td className="text-end tabular-nums">{N0(fxh.at(Number(s.revised_budget), s.period))}</td><td className="text-end tabular-nums">{N0(fxh.at(Number(s.eac), s.period))}</td><td className={`text-end tabular-nums ${Number(s.revised_budget) - Number(s.eac) < 0 ? 'text-danger' : 'text-ok'}`}>{N0(fxh.at(Number(s.revised_budget) - Number(s.eac), s.period))}</td></tr>)}</tbody></table>
                : <Empty compact title="Anlık görüntü yok" text="Tahmin sekmesinden ya da dönem kapanışında alınır." />}
            </Section>
          </aside>
        </div>
      </div>
    </div>
  );
}
