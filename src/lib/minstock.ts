/**
 * Minimum stock suggestion. Stock position = on hand + on the way (still open on approved orders) + open requests
 * (requisitions not yet ordered + unapproved orders). Decision and suggested quantity follow the position,
 * so material that is on the way or already requested is not asked for twice.
 */
export type MinRule = { min_qty: number | string | null; reorder_qty?: number | string | null; lead_days: number | string; daily_usage: number | string; policy?: string | null; cover_days?: number | string | null };
export type MinNums = { on_hand?: number | string | null; on_order?: number | string | null; open_req?: number | string | null };
export type MinPlan = { h: number; onOrder: number; openReq: number; pos: number; min: number; rop: number; q: number; state: 'under' | 'reorder' | 'ok'; days: number | null; eoq?: number | null; eoqFallback?: boolean };
/** Ordering cost S per order and holding cost H per unit per year. Missing → the old fixed-S rule is used. */
export type EoqInputs = { S?: number | string | null; H?: number | string | null };

/** Legacy EOQ (fixed S = 50, no holding cost): kept as the fallback so old rules behave the same. */
export const legacyEoq = (dailyUsage: number) => Math.sqrt(2 * dailyUsage * 365 * 50);

/** Economic order quantity sqrt(2·D·S/H); D = annual demand. Null when any input is missing or not positive. */
export function eoq(annualDemand: number, S?: number | string | null, H?: number | string | null): number | null {
  const s = Number(S), h = Number(H);
  if (!(annualDemand > 0) || S == null || H == null || !(s > 0) || !(h > 0)) return null;
  return Math.sqrt((2 * annualDemand * s) / h);
}

/** Holding cost per unit per year: explicit value wins, else holding % × unit cost. */
export function holdingCost(unitCost?: number | string | null, holdingPct?: number | string | null, perUnit?: number | string | null): number | null {
  if (perUnit != null && Number(perUnit) > 0) return Number(perUnit);
  const c = Number(unitCost), p = Number(holdingPct);
  return unitCost != null && holdingPct != null && c > 0 && p > 0 ? (c * p) / 100 : null;
}

export function minStockPlan(r: MinRule, n: MinNums, e?: EoqInputs): MinPlan {
  const h = Number(n.on_hand ?? 0), onOrder = Number(n.on_order ?? 0), openReq = Number(n.open_req ?? 0);
  const pos = h + onOrder + openReq;
  const min = Number(r.min_qty ?? 0), usage = Number(r.daily_usage ?? 0);
  const rop = min + Number(r.lead_days ?? 0) * usage;
  const gap = Math.max(rop - pos, 0);
  const state: MinPlan['state'] = pos < min ? 'under' : pos <= rop ? 'reorder' : 'ok';
  let q = 0;
  const eq = r.policy === 'eoq' ? eoq(usage * 365, e?.S, e?.H) : null;
  if (state !== 'ok') {
    if (r.policy === 'cover') q = gap + Number(r.cover_days ?? 0) * usage;
    else if (r.policy === 'eoq') q = Math.max(Math.round(eq ?? legacyEoq(usage)), Number(r.reorder_qty ?? 0), gap);
    else q = Number(r.reorder_qty ?? 0) || gap;
  }
  return { h, onOrder, openReq, pos, min, rop, q: Math.ceil(q), state, days: usage ? h / usage : null, eoq: eq, eoqFallback: r.policy === 'eoq' && eq === null };
}

// ───────────── Suggestions (never written automatically) ─────────────

/** z for a one-sided service level (0.5–0.9999), Acklam's inverse normal approximation. */
export function zForService(level: number): number {
  const p = level > 1 ? level / 100 : level;
  if (!(p > 0 && p < 1)) return 0;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - lo) return -zForService(1 - p);
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Safety stock SS = z·sqrt(L·σd² + d²·σL²). d, σd per day; L, σL in days. */
export function safetyStock(z: number, d: number, sd: number, L: number, sL = 0): number {
  const v = Math.max(L, 0) * sd * sd + d * d * sL * sL;
  return v > 0 && z > 0 ? z * Math.sqrt(v) : 0;
}

export type ServiceLevels = { A: number; B: number; C: number };
export const DEFAULT_SERVICE: ServiceLevels = { A: 98, B: 95, C: 90 };

/** Suggested min (= safety stock) and reorder point (= d·L + SS), rounded up. Null when there is no usage history. */
export function suggestMin(x: { d?: number | string | null; sd?: number | string | null; L?: number | string | null; sL?: number | string | null; abc?: string | null; levels?: Partial<ServiceLevels> }) {
  const d = Number(x.d ?? 0), sd = Number(x.sd ?? 0), L = Number(x.L ?? 0), sL = Number(x.sL ?? 0);
  if (!(d > 0)) return null;
  const cls = (x.abc === 'A' || x.abc === 'B' ? x.abc : 'C') as keyof ServiceLevels;
  const level = Number(x.levels?.[cls] ?? DEFAULT_SERVICE[cls]);
  const z = zForService(level);
  const ss = safetyStock(z, d, sd, L, sL);
  return { z, level, ss: Math.ceil(ss), rop: Math.ceil(d * L + ss) };
}

/** ABC by annual consumption value: cumulative share before the item < 80% → A, < 95% → B, else C (zero value → C). */
export function abcClasses(values: number[]): ('A' | 'B' | 'C')[] {
  const total = values.reduce((s, v) => s + Math.max(v, 0), 0);
  const order = values.map((v, i) => [Math.max(v, 0), i] as const).sort((a, b) => b[0] - a[0]);
  const out: ('A' | 'B' | 'C')[] = new Array(values.length).fill('C');
  let cum = 0;
  for (const [v, i] of order) { out[i] = !(total > 0) || v <= 0 ? 'C' : cum < 0.8 * total ? 'A' : cum < 0.95 * total ? 'B' : 'C'; cum += v; }
  return out;
}

/** Days of cover, annual turns and the dead-stock flag (no consumption in `deadDays`). */
export function stockHealth(x: { onHand: number; cons90: number; cons365: number; daysSinceIssue: number | null; daysSinceReceipt?: number | null; deadDays?: number }) {
  const daily = x.cons90 / 90, dead = x.deadDays ?? 180;
  const cover = x.onHand > 0 ? (daily > 0 ? x.onHand / daily : Infinity) : 0;
  const turns = x.onHand > 0 ? x.cons365 / x.onHand : null;
  const isDead = x.onHand > 0 && (x.daysSinceIssue === null ? (x.daysSinceReceipt ?? Infinity) >= dead : x.daysSinceIssue >= dead);
  return { cover, turns, dead: isDead };
}

export const COUNT_EVERY: Record<'A' | 'B' | 'C', number> = { A: 30, B: 91, C: 365 };
/** Days until the next suggested count (negative = overdue). Never counted → due now. */
export function countDue(cls: string | null | undefined, daysSinceCount: number | null, every: Partial<Record<'A' | 'B' | 'C', number>> = {}): number {
  const k = (cls === 'A' || cls === 'B' ? cls : 'C') as 'A' | 'B' | 'C';
  const n = Number(every[k] ?? COUNT_EVERY[k]);
  return daysSinceCount === null ? 0 : n - daysSinceCount;
}
