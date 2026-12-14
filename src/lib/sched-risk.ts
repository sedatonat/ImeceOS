/** Light Monte Carlo schedule risk for procurement packages. Pure, seeded (unit-tested in tests/sched-risk.test.mjs).
 *  Lead time ~ triangular(optimistic, most likely, pessimistic) weeks; default ±20 % around the most likely. */

const DAY = 864e5;
const addDays = (iso: string, d: number) => new Date(Date.parse(iso + 'T00:00:00Z') + Math.round(d) * DAY).toISOString().slice(0, 10);
const diffDays = (a: string, b: string) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / DAY);

/** Mulberry32: small seeded RNG in [0, 1). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Inverse-CDF sample of a triangular distribution. */
export function triangular(u: number, a: number, m: number, b: number) {
  if (b <= a) return m;
  const c = (m - a) / (b - a);
  return u < c ? a + Math.sqrt(u * (b - a) * (m - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - m));
}

/** Three points in weeks: missing optimistic / pessimistic = ±20 %; kept in order a ≤ m ≤ b. */
export function threePoint(likely: number | null | undefined, opt?: number | null, pess?: number | null, spread = 0.2) {
  if (likely === null || likely === undefined || !Number.isFinite(Number(likely))) return null;
  const m = Math.max(0, Number(likely));
  const a = opt === null || opt === undefined || opt === ('' as any) ? m * (1 - spread) : Math.max(0, Number(opt));
  const b = pess === null || pess === undefined || pess === ('' as any) ? m * (1 + spread) : Math.max(0, Number(pess));
  return { a: Math.min(a, m), m, b: Math.max(b, m) };
}

export type RiskInput = {
  ros: string | null; today: string;
  leadWeeks: number | null; leadOpt?: number | null; leadPess?: number | null;
  approvalWeeks?: number | null; inspectionWeeks?: number | null;
  orderDate?: string | null; expectedDelivery?: string | null; delivered?: boolean;
};
export type RiskResult = { p50: string; p80: string; pMeet: number | null; n: number } | null;

/** Simulated delivery dates. Start point follows proc-float: not ordered = today + approval; ordered = order date;
 *  forecast given = the forecast moves by (sample − most likely). Never earlier than today. */
export function simulateDelivery(x: RiskInput, iterations = 2000, seed = 1): RiskResult {
  if (x.delivered) return null;
  const tp = threePoint(x.leadWeeks, x.leadOpt, x.leadPess);
  if (!tp) return null;
  const appr = Math.max(0, Number(x.approvalWeeks ?? 0)) * 7, insp = Math.max(0, Number(x.inspectionWeeks ?? 0)) * 7;
  const r = rng(seed); const days: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const L = triangular(r(), tp.a, tp.m, tp.b) * 7;
    let d: string;
    if (x.expectedDelivery) d = addDays(x.expectedDelivery, L - tp.m * 7);
    else if (x.orderDate) d = addDays(x.orderDate, L + insp);
    else d = addDays(x.today, appr + L + insp);
    days.push(Math.max(0, diffDays(d, x.today)));
  }
  days.sort((a, b) => a - b);
  const q = (p: number) => days[Math.min(days.length - 1, Math.max(0, Math.ceil(p * days.length) - 1))];
  const pMeet = x.ros ? days.filter((d) => d <= diffDays(x.ros!, x.today)).length / days.length : null;
  return { p50: addDays(x.today, q(0.5)), p80: addDays(x.today, q(0.8)), pMeet, n: iterations };
}

/** Stable seed from an id so the same package gives the same numbers on every render. */
export function seedOf(id: string) { let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
