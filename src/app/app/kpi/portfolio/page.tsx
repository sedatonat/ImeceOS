import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, Pill, Spark, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum, pctText } from '@/lib/format';
import { DAY_KPIS, LOWER_KPIS } from '@/lib/kpi';
import { combine, kpiValue, portfolioKpis } from '@/lib/kpi-portfolio';
import { defaultMinN, sufficiency } from '@/lib/kpi-sufficiency';
import { rag } from '@/lib/vendorscore';
import { tx } from '@/lib/tx';
import { Gauge, ShieldAlert, Target } from 'lucide-react';
import { fetchAll } from '@/lib/fetch-all';
import { lastMonths } from '@/lib/procurement';
import { todayIst } from '@/lib/day';

type SP = { ay?: string; fam?: string; p?: string; off?: string; durum?: string };

/** KPI portfolio (M64): every KPI across projects, with target status, project columns and a trend of the frozen months. */
export default async function KpiPortfolio(props: { searchParams: Promise<SP> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const period = searchParams.ay ?? 'all';
  const months = lastMonths(todayIst()).reverse();
  const { data: allProjects } = await supabase.from('projects').select('id, job_no, name, is_active').order('job_no');
  const projects = (allProjects ?? []).filter((p: any) => (searchParams.p ? p.id === searchParams.p : p.is_active)).slice(0, 14);
  const trendFrom = months[5];
  const [{ data: defs }, { data: targets }, { data: snaps }, res] = await Promise.all([
    supabase.from('kpi_definitions').select('code, name, family, weighting, weight').eq('active', true).order('family').order('code'),
    supabase.from('kpi_targets').select('code, target, direction, amber_band, min_n'),
    fetchAll(() => supabase.from('kpi_snapshots').select('project_id, period, kpi_code, num_count, den_count, num_amount, den_amount').gte('period', trendFrom)),
    portfolioKpis(supabase, projects as any[], period),
  ]);
  const fams = Array.from(new Set((defs ?? []).map((d: any) => d.family)));
  const fam = searchParams.fam;
  const rows = (defs ?? []).filter((d: any) => (!fam || d.family === fam)).map((d: any) => {
    const t = (targets ?? []).find((x: any) => x.code === d.code) as any;
    const direction = (t?.direction ?? (DAY_KPIS.includes(d.code) || LOWER_KPIS.includes(d.code) ? 'lower' : 'higher')) as 'higher' | 'lower';
    const target = t ? Number(t.target) : null; const amber = t ? Number(t.amber_band) : 10; const minN = t?.min_n ?? defaultMinN(d.code);
    const per = projects.map((p: any) => ({ p, r: res.get(p.id)?.[d.code] ?? null }));
    const tot = combine(d.code, d.weighting, per.map((x) => x.r));
    const suf = sufficiency(tot.n, minN);
    const status = suf.ok ? rag(tot.value, target, direction, amber) : null;
    const trend = Array.from(new Set(((snaps ?? []) as any[]).filter((x) => x.kpi_code === d.code).map((x) => x.period))).sort().slice(-6)
      .map((pe) => combine(d.code, d.weighting, ((snaps ?? []) as any[]).filter((x) => x.kpi_code === d.code && x.period === pe)).value ?? 0);
    return { d, target, direction, tot, suf, status, per, trend, day: DAY_KPIS.includes(d.code) };
  });
  const off = rows.filter((r) => r.status === 'r' || r.status === 'a');
  const list = (searchParams.off === '1' ? off : rows);
  // Worst project cells: largest gap to target among sufficient samples.
  const cells = rows.flatMap((r) => r.target === null ? [] : r.per.flatMap(({ p, r: x }) => {
    const v = kpiValue(r.d.code, r.d.weighting, x); if (v === null || !x || !sufficiency(Number(x.den_count), defaultMinN(r.d.code)).ok) return [];
    const gap = r.direction === 'higher' ? r.target! - v : v - r.target!; return gap > 0 ? [{ code: r.d.code, name: r.d.name, p, gap, v, day: r.day }] : [];
  })).sort((a, b) => b.gap - a.gap).slice(0, 10);
  const keep = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ ...searchParams, ...o })) if (v) u.set(k, v as string); return `/app/kpi/portfolio?${u.toString()}`; };
  const fmt = (code: string, v: number | null) => (v === null ? '—' : DAY_KPIS.includes(code) ? tx('{n} d', { n: fmtNum(v, 1) }) : pctText(fmtNum(v, 1)));
  const tone = (s: string | null) => (s === 'g' ? 'text-ok' : s === 'a' ? 'text-warn' : s === 'r' ? 'text-danger' : 'text-muted');
  const chips = [searchParams.p && { label: `${tx('Project')}: ${(allProjects ?? []).find((p: any) => p.id === searchParams.p)?.job_no ?? ''}`, href: keep({ p: undefined }) }, fam && { label: `${tx('Family')}: ${fam}`, href: keep({ fam: undefined }) }, searchParams.off === '1' && { label: tx('Off target only'), href: keep({ off: undefined }) }].filter(Boolean) as { label: string; href: string }[];
  return (
    <div>
      <PageHead title={tx('KPI portfolio')} kicker={tx('Reports & KPI · all projects side by side · trend from frozen months')}>
        <Link href="/app/kpi" className="btn-ghost">{tx('KPI centre')}</Link>
        <Link href="/app/kpi/pareto" className="btn-ghost">{tx('Pareto analysis')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex flex-wrap items-center gap-2">
          <select name="ay" defaultValue={period} className="input !w-44"><option value="all">{tx('From project start')}</option>{months.map((m) => <option key={m} value={m}>{m}</option>)}</select>
          <select name="p" defaultValue={searchParams.p ?? ''} className="input !w-56"><option value="">{tx('All active projects')}</option>{(allProjects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
          <select name="fam" defaultValue={fam ?? ''} className="input !w-40"><option value="">{tx('All families')}</option>{fams.map((f) => <option key={f} value={f}>{f}</option>)}</select>
          <label className="flex items-center gap-1 text-[12px] text-muted"><input type="checkbox" name="off" value="1" defaultChecked={searchParams.off === '1'} />{tx('Off target only')}</label>
          <button className="btn-ghost">{tx('Show')}</button>
        </form>
        <FilterChips chips={chips} clear="/app/kpi/portfolio" />
        {projects.length > 0 && !res.size && <p className="rounded-lg border border-warn/40 bg-warn/10 px-4 py-2 text-[12px] text-ink">{tx('The figures could not be read this time. Open the page again in a few minutes.')}</p>}
        <StatGrid cols={3}>
          <Stat label={tx('Projects in view')} value={projects.length} icon={Gauge} sub={tx('{n} computed', { n: res.size })} />
          <Stat label={tx('KPIs off target')} value={off.length} icon={Target} tone={off.length ? 'warn' : 'ok'} sub={tx('of {n} KPIs with a target and enough data', { n: rows.filter((r) => r.status).length })} href={keep({ off: '1' })} />
          <Stat label={tx('Worst project results')} value={cells.length} icon={ShieldAlert} tone={cells.length ? 'danger' : 'ok'} sub={tx('largest gap to target, top 10 below')} />
        </StatGrid>
        {cells.length > 0 && (
          <div className="card p-3"><p className="kicker mb-2">{tx('Largest gaps to target')}</p>
            <ul className="grid gap-x-6 gap-y-1 text-[12px] md:grid-cols-2">{cells.map((c, i) => <li key={i} className="flex justify-between gap-2 border-b border-border/60 py-1"><span className="truncate"><span className="font-mono text-gold">{c.code}</span> {tx(c.name)} · {c.p.job_no}</span><span className="font-mono text-danger">{fmt(c.code, c.v)}</span></li>)}</ul></div>)}
        {!list.length ? <Empty title={tx('No KPIs to show')} /> : (
          <div className="card overflow-x-auto p-2">
            <table className="tbl min-w-full"><thead><tr><th>{tx('Criterion')}</th><th className="text-end">{tx('Portfolio')}</th><th className="text-end">{tx('Target')}</th><th>{tx('Status')}</th><th>{tx('Trend')}</th>{projects.map((p: any) => <th key={p.id} className="text-end font-mono text-[11px]" title={p.name}>{p.job_no}</th>)}</tr></thead>
              <tbody>{list.map((r) => (
                <tr key={r.d.code}>
                  <td><Link href={`/app/kpi?k=${r.d.code}`} className="text-gold">{tx(r.d.name)}</Link> <span className="font-mono text-[10px] text-muted">{r.d.code}</span><span className="block text-[10px] text-muted">{r.d.family}</span></td>
                  <td className={`text-end font-mono font-semibold ${tone(r.status)}`}>{fmt(r.d.code, r.tot.value)}<span className="block text-[10px] font-normal text-muted">n = {r.tot.n}</span></td>
                  <td className="text-end font-mono text-muted">{r.target === null ? '—' : `${r.direction === 'lower' ? '≤' : '≥'} ${r.day ? tx('{n} d', { n: fmtNum(r.target, 0) }) : pctText(fmtNum(r.target, 0))}`}</td>
                  <td>{!r.suf.ok ? <Pill tone="muted" title={tx('Fewer records than the minimum sample size; no target status is given.')}>{tx('Insufficient data')}</Pill> : r.status ? <Pill tone={r.status === 'g' ? 'ok' : r.status === 'a' ? 'warn' : 'danger'}>{r.status === 'g' ? tx('On target') : r.status === 'a' ? tx('Near target') : tx('Off target')}</Pill> : <span className="text-[11px] text-muted">—</span>}</td>
                  <td>{r.trend.length > 1 ? <Spark values={r.trend} tone={r.status === 'r' ? 'danger' : r.status === 'a' ? 'warn' : 'gold'} /> : <span className="text-[11px] text-muted">{tx('not enough frozen months')}</span>}</td>
                  {r.per.map(({ p, r: x }: any) => { const v = kpiValue(r.d.code, r.d.weighting, x); const ok = x && sufficiency(Number(x.den_count), defaultMinN(r.d.code)).ok; const g = ok ? rag(v, r.target, r.direction) : null; return <td key={p.id} className={`text-end font-mono text-[12px] ${tone(g)}`}>{fmt(r.d.code, v)}</td>; })}
                </tr>))}</tbody></table>
            <p className="p-2 text-[11px] text-muted">{tx('Percentage KPIs add the records of all projects; day KPIs are averaged by number of records. A cell is grey when there are too few records for a target status. The trend uses the months frozen in the KPI centre.')}</p>
          </div>)}
      </div>
    </div>
  );
}
