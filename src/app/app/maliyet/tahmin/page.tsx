import { Camera } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addMonths, CURVES, fxHistory, leafRows, loadCost, loadProjects, resolveCur, METHODS, monthLabel, monthRange, rollup, spread, thisMonth, totals } from '@/lib/finance';
import { CostNav, Help, N0, ProjectBar } from '../nav';
import { saveForecastRow, saveForecastSnapshot } from '../fin-actions';

/** Tahmin (forecast): WPS başına yöntem, fiziki %, elle ETC/EAC, zamana yayma eğrisi; 12 aylık dağılım; aylık anlık görüntü. */
export default async function Tahmin({ searchParams }: { searchParams: { p?: string; pb?: string; kur?: string } }) {
  const { supabase } = await requireActive();
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const d = await loadCost(supabase, pid, null, C.cur);
  const leaves = leafRows(d);
  const T = totals(rollup(d));
  const now = thisMonth();
  const months = monthRange(now, addMonths(now, 11));
  const { data: snaps } = await supabase.from('fin_forecast_snapshots').select('period, eac, revised_budget, actual, created_at').eq('project_id', pid).order('period', { ascending: false }).limit(12);
  const fxh = await fxHistory(supabase, C.cur, C.fxMode);
  const prev = new Map<string, number>();
  const lastSnap = snaps?.find((s) => s.period < now) ?? snaps?.[1];
  if (lastSnap) { const { data: full } = await supabase.from('fin_forecast_snapshots').select('data').eq('project_id', pid).eq('period', lastSnap.period).single(); for (const x of (full?.data ?? []) as any[]) prev.set(x.code, fxh.at(Number(x.eac), lastSnap.period)); }
  const spreads = leaves.map((r) => { const s = r.fc?.start_month && r.fc.start_month > now ? r.fc.start_month : now; const e = r.fc?.end_month && r.fc.end_month >= s ? r.fc.end_month : addMonths(now, 11); return spread(r.ftc, monthRange(s, e), r.fc?.curve ?? 'linear', r.fc?.spread); });
  const colTot = months.map((m) => spreads.reduce((a, s) => a + (s[m] ?? 0), 0));
  const beyond = spreads.reduce((a, s) => a + Object.entries(s).filter(([m]) => m > months[months.length - 1]).reduce((x, [, v]) => x + v, 0), 0);
  return (
    <div>
      <PageHead title="Tahmin (forecast)" kicker={`WPS başına tahmin yöntemi · FTC · EAC · zamana yayma · aylık anlık görüntü · ${d.cur}`} />
      <CostNav at="/app/maliyet/tahmin" p={pid} pb={C.pb} kur={C.kur} />
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} cur={C} />
        <StatGrid cols={4}>
          <Stat label="Öngörülen bütçe" value={N0(T.pb)} />
          <Stat label="Öngörülen maliyet" value={N0(T.pc)} sub={`Gerçekleşen ${N0(T.act)}`} />
          <Stat label="FTC (kalan)" value={N0(T.ftc)} />
          <Stat label="EAC" value={N0(T.eac)} tone={T.eac > T.pb ? 'danger' : 'ok'} sub={lastSnap ? `${lastSnap.period} görüntüsüne göre ${N0(T.eac - fxh.at(Number(lastSnap.eac), lastSnap.period))}` : 'Önceki görüntü yok'} />
        </StatGrid>

        <Section title="Aylık anlık görüntü" sub="Dönem EAC'sini saklar; EAC trendi ve önceki dönem farkı buradan gelir. Dönem kapanışında otomatik alınır." action={
          <form action={saveForecastSnapshot} className="flex items-center gap-2"><input type="hidden" name="project_id" value={pid} /><input name="period" defaultValue={now} className="input !w-28 !py-1.5 font-mono text-[12px]" /><button className="btn-gold !py-1.5"><Camera size={15} /> Görüntü al</button></form>}>
          {snaps?.length ? <div className="flex flex-wrap gap-2">{snaps.map((s) => <span key={s.period} className="chip"><b className="font-mono text-ink">{s.period}</b> EAC {N0(fxh.at(Number(s.eac), s.period))} · bütçe {N0(fxh.at(Number(s.revised_budget), s.period))}</span>)}</div> : <p className="text-[12px] text-muted">Henüz anlık görüntü yok.</p>}
        </Section>

        <Section title="WPS tahminleri" sub="Her satır ayrı kaydedilir · elle ve performans yönteminde gerekçe zorunlu" pad={false}>
          <div className="hidden grid-cols-[150px_repeat(4,minmax(0,1fr))_130px_70px_110px_100px_150px_minmax(0,1fr)_70px] gap-1.5 border-b border-border px-3 py-2 text-[10px] font-medium uppercase tracking-[0.1em] text-muted 2xl:grid">
            <span>WPS</span><span className="text-end">Öng. bütçe</span><span className="text-end">Öng. maliyet</span><span className="text-end">Gerçekleşen</span><span className="text-end">EAC · fark</span><span>Yöntem</span><span>Fiziki %</span><span>Elle tutar</span><span>Eğri</span><span>Başlangıç → bitiş</span><span>Gerekçe</span><span />
          </div>
          <div className="divide-y divide-border/60">
            {leaves.map((r) => { const pe = prev.get(r.code); return (
              <form key={r.code} id={`w-${r.code}`} action={saveForecastRow} className="grid gap-1.5 px-3 py-2 text-[12px] sm:grid-cols-4 2xl:grid-cols-[150px_repeat(4,minmax(0,1fr))_130px_70px_110px_100px_150px_minmax(0,1fr)_70px] 2xl:items-center">
                <input type="hidden" name="project_id" value={pid} /><input type="hidden" name="wps_code" value={r.code} />
                <span className="truncate sm:col-span-4 2xl:col-span-1"><b className="code text-gold">{r.code}</b> {r.name}{r.fc?.legacy && <span className="ms-1 text-[10px] text-warn">eski ETC</span>}</span>
                <span className="text-end tabular-nums">{N0(r.pb)}</span><span className="text-end tabular-nums">{N0(r.pc)}</span><span className="text-end tabular-nums">{N0(r.act)}</span>
                <span className={`text-end tabular-nums font-semibold ${r.over < -0.5 ? 'text-danger' : ''}`} title={`FTC ${N0(r.ftc)} · fazla/eksik ${N0(r.over)}`}>{N0(r.eac)}{pe !== undefined && Math.abs(r.eac - pe) > 0.5 && <span className={`ms-1 text-[10px] ${r.eac > pe ? 'text-danger' : 'text-ok'}`}>{r.eac > pe ? '▲' : '▼'}{N0(Math.abs(r.eac - pe))}</span>}</span>
                <select name="method" defaultValue={r.fc?.legacy ? 'manual_etc' : r.fc?.method ?? 'auto'} className="input !py-1 text-[12px]" title={METHODS.map((m) => `${m[1]}: ${m[2]}`).join('\n')}>{METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <input name="pct_complete" defaultValue={r.fc?.pct_complete ?? ''} placeholder="%" className="input !py-1 text-end text-[12px]" />
                <input name="manual_value" defaultValue={r.fc?.manual_value ?? ''} placeholder="ETC / EAC" className="input !py-1 text-end text-[12px]" />
                <select name="curve" defaultValue={r.fc?.curve ?? 'linear'} className="input !py-1 text-[12px]">{CURVES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <span className="flex gap-1"><input name="start_month" defaultValue={r.fc?.start_month ?? ''} placeholder={now} className="input !px-1.5 !py-1 font-mono text-[11px]" /><input name="end_month" defaultValue={r.fc?.end_month ?? ''} placeholder={addMonths(now, 11)} className="input !px-1.5 !py-1 font-mono text-[11px]" /></span>
                <input name="note" defaultValue={r.fc?.legacy ? 'Eski ETC kaydından' : r.fc?.note ?? ''} placeholder="Gerekçe" className="input !py-1 text-[12px]" />
                <button className="btn-ghost !py-1 text-[12px]">Kaydet</button>
                {r.fc?.curve === 'manual' && <details className="sm:col-span-4 2xl:col-span-12"><summary className="cursor-pointer text-[11px] text-gold">Elle aylık dağılım ({N0(Object.values(r.fc.spread ?? {}).reduce((a, b) => a + Number(b), 0))} / FTC {N0(r.ftc)})</summary>
                  <div className="mt-1 grid grid-cols-4 gap-1 sm:grid-cols-6 xl:grid-cols-12">{months.map((m) => <label key={m} className="text-[10px] text-muted">{monthLabel(m)}<input name={`m_${m}`} defaultValue={r.fc?.spread?.[m] ?? ''} className="input !px-1.5 !py-1 text-end text-[11px]" /></label>)}</div></details>}
              </form>); })}
          </div>
          {!leaves.length && <Empty title="Tahmin edilecek WPS yok" text="Önce bütçe ya da taahhüt girin." />}
        </Section>

        <Section title="Aylık maliyet tahmini (FTC dağılımı)" sub={`Önümüzdeki 12 ay · eğri ve tarihlerle · 12 ay sonrası: ${N0(beyond)}`} pad={false}>
          <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th className="sticky start-0 bg-surface">WPS</th>{months.map((m) => <th key={m} className="text-end">{monthLabel(m)}</th>)}</tr></thead>
            <tbody>{leaves.map((r, i) => Object.values(spreads[i]).some((v) => Math.abs(v) > 0.5) ? <tr key={r.code}><td className="sticky start-0 bg-surface code">{r.code}</td>{months.map((m) => <td key={m} className="text-end tabular-nums text-[12px]">{spreads[i][m] ? N0(spreads[i][m]) : '—'}</td>)}</tr> : null)}</tbody>
            <tfoot><tr className="font-semibold"><td className="sticky start-0 bg-surface">Toplam</td>{colTot.map((v, i) => <td key={i} className="text-end tabular-nums">{N0(v)}</td>)}</tr></tfoot></table></div>
        </Section>
        <Help>
          <p><b>Yöntemler</b> (InEight Control ve Procore'dan): {METHODS.map((m) => `${m[1]} — ${m[2]}`).join(' · ')}.</p>
          <p><b>Eğriler</b> (Procore Advanced Forecasting): doğrusal eşit dağıtır; öne yüklü başta, arkaya yüklü sonda, çan ortada yoğunlaşır; elle seçilince aylık tutarlar satırın altında girilir. Dağılım FTC'yi bu aydan bitiş ayına yayar; baz eğri (S-eğrisinde) revize bütçeyi başlangıç–bitiş arasına yayar.</p>
          <p>Ayda bir "Görüntü al" ile dönem EAC'si saklanır (C-09); bir önceki görüntüye göre artış ▲ kırmızı, azalış ▼ yeşil gösterilir.</p>
        </Help>
      </div>
    </div>
  );
}
