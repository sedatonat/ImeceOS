/** Vendor scorecard without price: quality and delivery come from v_vendor_perf, HSE / documents / service from periodic 1–5 ratings. Pure functions only. */
export type Criterion = 'quality' | 'delivery' | 'hse' | 'documents' | 'service';
export const CRITERIA: Criterion[] = ['quality', 'delivery', 'hse', 'documents', 'service'];
export type Weights = Record<Criterion, number> & { preferred: number; approved: number };
export const DEFAULT_WEIGHTS: Weights = { quality: 30, delivery: 30, hse: 15, documents: 15, service: 10, preferred: 85, approved: 60 };
export type Perf = { deliveries?: number | null; on_time_pct?: number | null; otif_pct?: number | null; ppm?: number | null; ncr_count?: number | null; received_qty?: number | null };
export type Band = 'preferred' | 'approved' | 'watch';

const clamp = (x: number) => Math.max(0, Math.min(100, x));
const n = (x: unknown) => (x === null || x === undefined || x === '' ? null : Number(x));

/** Quality 0–100: 100 minus 1 point per 100 PPM rejected, minus 5 per NCR (max 40). Null when there is neither a receipt nor an NCR. */
export function qualityScore(p: Perf): number | null {
  const rec = n(p.received_qty) ?? 0, ncr = n(p.ncr_count) ?? 0, ppm = n(p.ppm);
  if (rec <= 0 && ncr === 0) return null;
  return clamp(100 - (ppm ?? 0) / 100 - Math.min(40, ncr * 5));
}
/** Delivery 0–100: OTIF % when measured, else on-time %; null without dated deliveries. */
export function deliveryScore(p: Perf): number | null {
  const o = n(p.otif_pct), t = n(p.on_time_pct);
  return o !== null ? clamp(o) : t !== null ? clamp(t) : null;
}
/** Average of 1–5 ratings mapped to 0–100 (1 → 0, 5 → 100). */
export function ratingScore(scores: number[]): number | null {
  const v = scores.filter((x) => x >= 1 && x <= 5);
  return v.length ? clamp(((v.reduce((a, x) => a + x, 0) / v.length - 1) / 4) * 100) : null;
}
export function band(score: number | null, w: Pick<Weights, 'preferred' | 'approved'> = DEFAULT_WEIGHTS): Band | null {
  if (score === null) return null;
  return score >= w.preferred ? 'preferred' : score >= w.approved ? 'approved' : 'watch';
}
/** Weighted score over the criteria that have a value; missing criteria are left out and the weights re-normalised. */
export function weightedScore(parts: Partial<Record<Criterion, number | null>>, w: Weights = DEFAULT_WEIGHTS) {
  let sw = 0, sx = 0; const used: Criterion[] = [];
  for (const c of CRITERIA) { const v = parts[c]; if (v === null || v === undefined || !(w[c] > 0)) continue; sw += w[c]; sx += w[c] * v; used.push(c); }
  const score = sw ? Math.round((sx / sw) * 10) / 10 : null;
  return { score, band: band(score, w), used };
}
/** Weights row for a vendor: first category-specific row matching one of its categories, else the company default, else built-in defaults. */
export function pickWeights(rows: any[] | null | undefined, categories: string[] = []): Weights {
  const toW = (r: any): Weights => ({ quality: Number(r.w_quality), delivery: Number(r.w_delivery), hse: Number(r.w_hse), documents: Number(r.w_documents), service: Number(r.w_service), preferred: Number(r.band_preferred), approved: Number(r.band_approved) });
  const list = rows ?? [];
  const cat = list.find((r) => r.category_code && categories.map((c) => c.toUpperCase()).includes(String(r.category_code).toUpperCase()));
  const def = list.find((r) => !r.category_code);
  return cat ? toW(cat) : def ? toW(def) : DEFAULT_WEIGHTS;
}
/** Full scorecard for one vendor. */
export function scorecard(perf: Perf | null | undefined, ratings: { criterion: string; score: number }[], w: Weights = DEFAULT_WEIGHTS) {
  const r = (c: string) => ratingScore(ratings.filter((x) => x.criterion === c).map((x) => Number(x.score)));
  const parts = { quality: perf ? qualityScore(perf) : null, delivery: perf ? deliveryScore(perf) : null, hse: r('hse'), documents: r('documents'), service: r('service') };
  return { parts, ...weightedScore(parts, w) };
}
/** Current quarter label, e.g. 2026-Q4. */
export const quarterOf = (d = new Date()) => `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
/** Red / amber / green status against a KPI target. */
export function rag(value: number | null, target: number | null | undefined, direction: 'higher' | 'lower' = 'higher', amber = 10): 'g' | 'a' | 'r' | null {
  if (value === null || target === null || target === undefined) return null;
  const gap = direction === 'higher' ? target - value : value - target;
  return gap <= 0 ? 'g' : gap <= amber ? 'a' : 'r';
}
/** Sample standard deviation helper used by the lead-time KPI. */
export function stdev(xs: number[]): number | null {
  if (xs.length < 2) return null;
  const m = xs.reduce((a, x) => a + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}
/** Supply risk matrix level for a 5×5 score. */
export const riskLevel = (score: number) => (score >= 15 ? 'high' : score >= 8 ? 'medium' : 'low');
