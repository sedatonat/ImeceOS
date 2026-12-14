import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { tx } from './tx';

/** NCR time to close, ageing and chronic causes (M62). The pure helpers are unit tested. */
export const NCR_TARGET_DAYS = 15;          // target days to close (training notes)
export const CHRONIC_WINDOW_DAYS = 90;
export const CHRONIC_MIN = 3;                // the third NCR with the same cause and scope inside the window
export type AgeBucket = '0-7' | '8-30' | '31+';
export const BUCKETS: AgeBucket[] = ['0-7', '8-30', '31+'];

const DAY = 864e5;
const t = (d: string) => Date.parse(d.length <= 10 ? d + 'T00:00:00Z' : d);

/** Whole days an NCR was (or is) open: created → closed date, or created → today while open. Never negative. */
export function daysOpen(created: string | null | undefined, closed: string | null | undefined, today: string): number | null {
  if (!created) return null;
  const a = t(created.slice(0, 10));
  const b = closed ? t(closed.slice(0, 10)) : t(today);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / DAY));
}
export const bucketOf = (days: number): AgeBucket => (days <= 7 ? '0-7' : days <= 30 ? '8-30' : '31+');
export function median(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
export const mean = (xs: number[]): number | null => (xs.length ? Math.round((xs.reduce((a, x) => a + x, 0) / xs.length) * 10) / 10 : null);

export type CauseRow = { id: string; created_at: string; cause: string | null | undefined; scope: string | null | undefined };
/**
 * Chronic NCRs: the same cause in the same scope (vendor, else project) at least `min` times inside `windowDays`,
 * counted up to and including the NCR itself. Rows without a cause or scope are never chronic.
 * Returns id → number of occurrences in its window.
 */
export function chronicMap(rows: CauseRow[], windowDays = CHRONIC_WINDOW_DAYS, min = CHRONIC_MIN): Map<string, number> {
  const groups = new Map<string, { id: string; at: number }[]>();
  for (const r of rows) {
    if (!r.cause || !r.scope) continue;
    const at = t(r.created_at);
    if (Number.isNaN(at)) continue;
    const k = r.cause + '|' + r.scope;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push({ id: r.id, at });
  }
  const out = new Map<string, number>();
  for (const g of groups.values()) {
    g.sort((a, b) => a.at - b.at);
    let lo = 0;
    for (let i = 0; i < g.length; i++) {
      while (g[i].at - g[lo].at > windowDays * DAY) lo++;
      const n = i - lo + 1;
      if (n >= min) out.set(g[i].id, n);
    }
  }
  return out;
}

/** Alert centre entries: causes that repeated at least CHRONIC_MIN times in the last CHRONIC_WINDOW_DAYS days. Owner: QA/QC. */
export async function ncrChronicAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const from = new Date(t(today) - CHRONIC_WINDOW_DAYS * DAY).toISOString().slice(0, 10);
  const { data, error } = await s.from('ncr').select('id, number, title, created_at, root_cause_code, vendor_id, project_id, vendors:vendor_id(name)').gte('created_at', from).not('root_cause_code', 'is', null).limit(5000);
  if (error) return [];
  const rows = (data ?? []) as any[];
  const groups = new Map<string, any[]>();
  for (const r of rows) { const sc = r.vendor_id ?? r.project_id; if (!sc) continue; const k = r.root_cause_code + '|' + sc; (groups.get(k) ?? groups.set(k, []).get(k)!).push(r); }
  const out = Array.from(groups.values()).filter((g) => g.length >= CHRONIC_MIN).map((g) => {
    const last = g.sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    return { label: `${last.root_cause_code} × ${g.length}`, sub: `${last.vendors?.name ?? ''} ${last.number} · ${last.title ?? ''}`.trim(), href: '/app/qaqc/ncr-ageing?durum=chronic', when: last.created_at.slice(0, 10) };
  });
  return [{ key: 'ncr-kronik', group: tx('Quality'), level: 'a', title: tx('Chronic NCR cause'), owner: 'QA/QC', why: tx('The same cause came back three or more times within 90 days for the same vendor or project.'), rows: out }];
}
