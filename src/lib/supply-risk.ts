import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { kraljic } from './procstages';
import { tx, L } from './tx';
import { vendorBlockReason } from './vendors';

export const RISK_CATEGORIES = L<[string, string][]>([['single_source', 'Single / sole source'], ['capacity', 'Vendor capacity'], ['quality', 'Quality'], ['delivery', 'Delivery / lead time'], ['financial', 'Vendor financial health'], ['geopolitical', 'Geopolitical / sanctions'], ['logistics', 'Logistics / transport'], ['compliance', 'Compliance / HSE'], ['other', 'Other']]);
export const RISK_RESPONSES = L<[string, string, string][]>([['tolerate', 'Tolerate', 'Accept and monitor'], ['treat', 'Treat', 'Reduce probability or impact'], ['transfer', 'Transfer', 'Insurance, contract terms, client'], ['terminate', 'Terminate', 'Change source or design to remove it']]);

export type Pkg = { id: string; project_id: string; package_code: string; title: string; supply_risk: number | null; profit_impact: number | null; category_code?: string | null; mr?: { category_code?: string | null } | null };
export type Vend = { id: string; status: string; category_codes: string[] | null; approved_until: string | null };

/** Qualified vendor = active, approval not expired, and the category is in its category codes. */
export const qualified = (v: Vend, cat: string, today: string) =>
  !vendorBlockReason(v, today) && (v.category_codes ?? []).some((c) => c.toUpperCase() === cat.toUpperCase());

/** Strategic or bottleneck packages with fewer than 2 qualified vendors. A package with no category cannot be checked and is listed with count null. */
export function singleSource(pkgs: Pkg[], vendors: Vend[], today: string) {
  return pkgs.flatMap((p) => {
    const k = kraljic(p.supply_risk, p.profit_impact)?.k;
    if (k !== 'strategic' && k !== 'bottleneck') return [];
    const cat = p.category_code || p.mr?.category_code || null;
    const n = cat ? vendors.filter((v) => qualified(v, cat, today)).length : null;
    return n === null || n < 2 ? [{ p, k, cat, n }] : [];
  });
}

export async function supplyRiskAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const [{ data: pk }, { data: vs }, { data: rk }] = await Promise.all([
    s.from('proc_schedule').select('id, project_id, package_code, title, supply_risk, profit_impact, category_code, mr(category_code)').gte('supply_risk', 2),
    s.from('vendors').select('id, status, category_codes, approved_until').eq('status', 'active'),
    s.from('supply_risks').select('id, title, review_due, schedule_id, score').eq('status', 'open'),
  ]);
  const covered = new Set(((rk ?? []) as any[]).filter((r) => r.schedule_id).map((r) => r.schedule_id));
  const ss = singleSource((pk ?? []) as any[], (vs ?? []) as any[], today).filter((x) => !covered.has(x.p.id));
  return [
    { key: 'tek-kaynak', group: tx('Purchasing'), level: 'r', title: tx('Strategic / bottleneck package with fewer than 2 qualified vendors'), owner: tx('Buyer · category manager'),
      why: tx('Qualify a second source or record the risk. Click to open a risk record for the package.'),
      rows: ss.map(({ p, k, cat, n }) => ({ label: p.package_code, sub: `${p.title} · ${k === 'strategic' ? tx('Strategic') : tx('Bottleneck')} · ${cat ? tx('{n} qualified in {c}', { n: n ?? 0, c: cat }) : tx('no category code')}`, href: `/app/supply-risks?new=1&schedule=${p.id}&category=single_source` })) },
    { key: 'risk-gozden', group: tx('Purchasing'), level: 'a', title: tx('Supply risk past its review date'), owner: tx('Risk owner'), why: tx('Review the risk: update probability / impact, the action or close it.'),
      rows: ((rk ?? []) as any[]).filter((r) => r.review_due && r.review_due < today).map((r) => ({ label: r.title, sub: tx('score {s}', { s: r.score }), href: `/app/supply-risks?id=${r.id}`, when: r.review_due })) },
  ];
}
