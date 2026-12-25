import type { SupabaseClient } from '@supabase/supabase-js';
import { computeKpis, pct, DAY_KPIS } from './kpi';
import { kpiStore } from './kpi-store';

/** KPI portfolio (M64): one result per project from the project KPI engine, combined across projects. */
export type Totals = { den_count: number; num_count: number; den_amount: number; num_amount: number };

/** Score of one KPI result, as on the KPI centre: days for day KPIs, otherwise count / amount / average of both (in %). */
export function kpiValue(code: string, weighting: string, r: Totals | null | undefined): number | null {
  if (!r) return null;
  if (DAY_KPIS.includes(code)) return r.den_count ? r.num_amount : null;
  const c = pct(r.num_count, r.den_count), a = pct(r.num_amount, r.den_amount);
  return weighting === 'count' ? c : weighting === 'amount' ? a : c === null ? a : a === null ? c : (c + a) / 2;
}

/** Combine several projects. Percentage KPIs: add the counts and amounts; day KPIs: average of the project values weighted by records. */
export function combine(code: string, weighting: string, rs: (Totals | null | undefined)[]): { value: number | null; n: number } {
  const list = rs.filter((r): r is Totals => !!r && Number(r.den_count) > 0);
  const n = list.reduce((a, r) => a + Number(r.den_count), 0);
  if (!list.length) return { value: null, n: 0 };
  if (DAY_KPIS.includes(code)) return { value: list.reduce((a, r) => a + Number(r.num_amount) * Number(r.den_count), 0) / n, n };
  const sum = list.reduce((a, r) => ({ den_count: a.den_count + Number(r.den_count), num_count: a.num_count + Number(r.num_count), den_amount: a.den_amount + Number(r.den_amount), num_amount: a.num_amount + Number(r.num_amount) }), { den_count: 0, num_count: 0, den_amount: 0, num_amount: 0 });
  return { value: kpiValue(code, weighting, sum), n };
}

/** The KPI totals of several projects. Each source is read once for all of them (kpi-store.ts); the records behind a KPI are on the KPI centre of the project.
 *  When a source cannot be read the map stays empty: the page says so instead of showing half a result. */
export async function portfolioKpis(s: SupabaseClient, projects: { id: string; job_no: string }[], period: string): Promise<Map<string, Record<string, Totals>>> {
  const once = kpiStore(s);
  try {
    const all = await Promise.all(projects.map(async (p) => [p.id, await computeKpis(once, p.id, p.job_no, period)] as const));
    return new Map(all.map(([id, k]) => [id, Object.fromEntries(Object.entries(k).map(([code, r]) => [code, { den_count: r.den_count, num_count: r.num_count, den_amount: r.den_amount, num_amount: r.num_amount }]))]));
  } catch { return new Map(); }
}
