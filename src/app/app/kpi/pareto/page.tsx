import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Section, StatusTabs, FilterChips } from '@/components/ui';
import { Pareto } from '@/components/Pareto';
import { requireActive } from '@/lib/session';
import { rateFn } from '@/lib/cost';
import { fmtNum } from '@/lib/format';
import { periodRange, type ParetoIn } from '@/lib/pareto';
import { tx } from '@/lib/tx';
import { fetchAll } from '@/lib/fetch-all';
import { todayIst } from '@/lib/day';

type SP = { src?: string; per?: string; by?: string; p?: string; top?: string; th?: string };

/** Pareto analysis (M63): NCR causes and spend. Period and project are screen filters; the 80 % line is adjustable. */
export default async function ParetoPage(props: { searchParams: Promise<SP> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst();
  const src = searchParams.src === 'spend' ? 'spend' : 'ncr';
  const per = ['q', 'q-1', 'y', 'all'].includes(searchParams.per ?? '') ? searchParams.per! : 'y';
  const by = searchParams.by ?? (src === 'ncr' ? 'cause' : 'vendor');
  const top = Math.min(25, Math.max(3, Number(searchParams.top) || 10));
  const th = Math.min(99, Math.max(50, Number(searchParams.th) || 80));
  const [from, to] = periodRange(per, today);
  const prevPer = per === 'q' ? 'q-1' : null;
  const [pFrom, pTo] = prevPer ? periodRange(prevPer, today) : [null, null];
  const inR = (d: string | null | undefined, a: string | null, b: string | null) => !!d && (!a || d.slice(0, 10) >= a) && (!b || d.slice(0, 10) < b);
  const { data: projects } = await supabase.from('projects').select('id, job_no, name').order('job_no');
  let items: ParetoIn[] = []; let note: string | null = null; let valueText: ((v: number) => string) | undefined; let unit: string | undefined;

  if (src === 'ncr') {
    const [{ data: ncr }, { data: causes }] = await Promise.all([
      supabase.from('ncr').select('id, created_at, root_cause_code, project_id').neq('status', 'draft').neq('status', 'void').limit(20000),
      supabase.from('qc_root_causes').select('code, category, name'),
    ]);
    const cm = new Map(((causes ?? []) as any[]).map((c) => [c.code, c]));
    const rows = ((ncr ?? []) as any[]).filter((n) => !searchParams.p || n.project_id === searchParams.p);
    const key = (n: any) => { const c = cm.get(n.root_cause_code); return by === 'category' ? (c?.category ?? '—') : (n.root_cause_code ?? '—'); };
    const label = (k: string) => (by === 'category' ? (k === '—' ? tx('No cause entered') : k) : k === '—' ? tx('No cause entered') : `${k} · ${cm.get(k)?.name ?? ''}`);
    const cur = new Map<string, number>(), prev = new Map<string, number>();
    for (const n of rows) { const k = key(n); if (inR(n.created_at, from, to) || per === 'all') cur.set(k, (cur.get(k) ?? 0) + 1); if (prevPer && inR(n.created_at, pFrom, pTo)) prev.set(k, (prev.get(k) ?? 0) + 1); }
    items = Array.from(cur.entries()).map(([k, v]) => ({ key: k, label: label(k), value: v, prev: prevPer ? prev.get(k) ?? 0 : undefined }));
    unit = tx('Number of NCRs created in the period.');
  } else {
    const [{ data: pos }, rate] = await Promise.all([
      fetchAll(() => supabase.from('v_po').select('id, job_no, vendor_name, net_total, currency, status, created_at').in('status', ['approved', 'closed'])),
      rateFn(supabase),
    ]);
    const job = (projects ?? []).find((p: any) => p.id === searchParams.p)?.job_no;
    const rows = ((pos ?? []) as any[]).filter((o) => !job || o.job_no === job);
    if (rows.length && rows.every((o) => o.net_total === null)) note = tx('You do not have the right to see order prices, so spend cannot be shown.');
    const key = (o: any) => (by === 'project' ? o.job_no : o.vendor_name) ?? '—';
    const cur = new Map<string, number>(), prev = new Map<string, number>();
    for (const o of rows) { const a = Number(o.net_total ?? 0) * rate(o.currency); const k = key(o); if (inR(o.created_at, from, to) || per === 'all') cur.set(k, (cur.get(k) ?? 0) + a); if (prevPer && inR(o.created_at, pFrom, pTo)) prev.set(k, (prev.get(k) ?? 0) + a); }
    items = Array.from(cur.entries()).map(([k, v]) => ({ key: k, label: k === '—' ? tx('Not entered') : k, value: Math.round(v), prev: prevPer ? Math.round(prev.get(k) ?? 0) : undefined }));
    valueText = (v) => (v >= 1e6 ? tx('{a} M', { a: fmtNum(v / 1e6, 1) }) : fmtNum(v, 0));
    unit = tx('Order net value in TRY at the latest rates, approved and closed orders.');
  }
  const keep = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ ...searchParams, ...o })) if (v) u.set(k, v as string); return `/app/kpi/pareto?${u.toString()}`; };
  const PER: [string, string][] = [['q', tx('This quarter')], ['q-1', tx('Last quarter')], ['y', tx('Last 12 months')], ['all', tx('All time')]];
  const BY = src === 'ncr' ? [['cause', tx('By cause')], ['category', tx('By cause category')]] : [['vendor', tx('By vendor')], ['project', tx('By project')]];
  const chips = [searchParams.p && { label: `${tx('Project')}: ${(projects ?? []).find((p: any) => p.id === searchParams.p)?.job_no ?? ''}`, href: keep({ p: undefined }) }].filter(Boolean) as { label: string; href: string }[];
  return (
    <div>
      <PageHead title={tx('Pareto analysis')} kicker={tx('Reports & KPI · which few causes explain most of the problem')}>
        <Link href="/app/qaqc/ncr-ageing" className="btn-ghost">{tx('NCR ageing')}</Link>
        <Link href="/app/kpi" className="btn-ghost">{tx('KPI centre')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={src} href={(k) => keep({ src: k, by: undefined })} tabs={[{ k: 'ncr', l: tx('NCR causes') }, { k: 'spend', l: tx('Spend') }]} />
        <form className="flex flex-wrap items-center gap-2"><input type="hidden" name="src" value={src} />
          <select name="per" defaultValue={per} className="input !w-44">{PER.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select name="by" defaultValue={by} className="input !w-48">{BY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select name="p" defaultValue={searchParams.p ?? ''} className="input !w-48"><option value="">{tx('All projects')}</option>{(projects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select>
          <label className="text-[12px] text-muted">{tx('Top')} <input name="top" type="number" min={3} max={25} defaultValue={top} className="input !w-16" /></label>
          <label className="text-[12px] text-muted">{tx('Line at')} % <input name="th" type="number" min={50} max={99} defaultValue={th} className="input !w-16" /></label>
          <button className="btn-ghost">{tx('Show')}</button></form>
        <FilterChips chips={chips} clear={keep({ p: undefined })} />
        <Section title={src === 'ncr' ? tx('NCR causes') : tx('Spend')} sub={PER.find(([k]) => k === per)?.[1]}>
          {note ? <p className="text-sm text-muted">{note}</p> : <Pareto items={items} top={top} threshold={th} valueText={valueText} unit={unit} prevLabel={prevPer ? tx('Last quarter') : undefined} />}
        </Section>
        <p className="text-[11px] text-muted">{tx('The 80 % line is a rule of thumb. If the bars are nearly flat, the categories are too broad: split them and look again.')}</p>
      </div>
    </div>
  );
}
