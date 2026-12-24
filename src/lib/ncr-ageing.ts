import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { tx } from './tx';
import { istDay } from './day';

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

/** Company setting (0099, ncr_chronic_policy): how many, in how many days, and what counts as "the same". */
export type SameBy = 'cause_vendor' | 'cause' | 'vendor';
export type ChronicRule = { min_count: number; window_days: number; same_by: SameBy };
export const CHRONIC_DEFAULT: ChronicRule = { min_count: CHRONIC_MIN, window_days: CHRONIC_WINDOW_DAYS, same_by: 'cause_vendor' };

export async function chronicRule(s: SupabaseClient): Promise<ChronicRule> {
  const { data } = await s.from('ncr_chronic_policy').select('min_count, window_days, same_by').maybeSingle();
  return (data as ChronicRule | null) ?? CHRONIC_DEFAULT;
}

export type CauseRow = { id: string; created_at: string; cause: string | null | undefined; scope: string | null | undefined; vendor?: string | null };

/** Grouping key of one NCR, or null when it lacks what the rule compares. "cause + vendor" falls back to the project without a vendor. */
export function chronicKey(r: CauseRow, sameBy: SameBy = 'cause_vendor'): string | null {
  if (sameBy === 'cause') return r.cause || null;
  if (sameBy === 'vendor') return r.vendor || null;
  return r.cause && r.scope ? r.cause + '|' + r.scope : null;
}
/**
 * Chronic NCRs: the same group (see chronicKey) at least `min` times inside `windowDays`,
 * counted up to and including the NCR itself. Rows without the compared fields are never chronic.
 * Returns id → number of occurrences in its window.
 */
export function chronicMap(rows: CauseRow[], windowDays = CHRONIC_WINDOW_DAYS, min = CHRONIC_MIN, sameBy: SameBy = 'cause_vendor'): Map<string, number> {
  const groups = new Map<string, { id: string; at: number }[]>();
  for (const r of rows) {
    const k = chronicKey(r, sameBy);
    if (!k) continue;
    const at = t(r.created_at);
    if (Number.isNaN(at)) continue;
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

export type ChronicGroup = { label: string; sub: string; href: string; when: string; n: number };

/** Groups that reach the rule inside the last window, newest first. */
export async function chronicGroups(s: SupabaseClient, today: string, rule: ChronicRule): Promise<ChronicGroup[]> {
  const from = new Date(t(today) - rule.window_days * DAY).toISOString().slice(0, 10);
  const { data, error } = await s.from('ncr').select('id, number, title, created_at, root_cause_code, vendor_id, project_id, vendors:vendor_id(name)')
    .gte('created_at', from).not('status', 'in', '(draft,void)').limit(5000);
  if (error) throw error;
  const groups = new Map<string, any[]>();
  for (const r of (data ?? []) as any[]) {
    const k = chronicKey({ id: r.id, created_at: r.created_at, cause: r.root_cause_code, scope: r.vendor_id ?? r.project_id, vendor: r.vendor_id }, rule.same_by);
    if (k) (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
  }
  return Array.from(groups.values()).filter((g) => g.length >= rule.min_count).map((g) => {
    const last = g.sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const head = rule.same_by === 'vendor' ? last.vendors?.name : last.root_cause_code;
    const who = rule.same_by === 'cause_vendor' ? last.vendors?.name ?? '' : '';
    return { label: `${head ?? '—'} × ${g.length}`, sub: `${who} ${last.number} · ${last.title ?? ''}`.trim(), href: '/app/qaqc/ncr-ageing?durum=chronic', when: istDay(last.created_at), n: g.length };
  }).sort((a, b) => b.when.localeCompare(a.when));
}

/** Alert centre entry for the chronic groups. Owner: QA/QC. */
export async function ncrChronicAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  try {
    const rule = await chronicRule(s);
    const rows = await chronicGroups(s, today, rule);
    return [{ key: 'ncr-kronik', group: tx('Quality'), level: 'a', title: tx('Chronic nonconformity'), owner: 'QA/QC', why: tx('The same group came back {m} or more times within {d} days.', { m: rule.min_count, d: rule.window_days }), rows }];
  } catch { return []; }
}
