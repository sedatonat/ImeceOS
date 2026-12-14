// Purchase price trend per material: last / average / min price and last 3 vs previous 3 purchases. Pure functions.

export type PricePoint = { date: string; unit_price: number | string; description?: string | null; stock_code?: string | null; unit?: string | null; currency?: string | null };
export type Trend = { n: number; last: number; avg: number; min: number; max: number; recentAvg: number | null; prevAvg: number | null; changePct: number | null };

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Trend of one material in one unit and currency. Needs at least 4 purchases for a change (3 recent + ≥1 previous). */
export function priceTrend(points: PricePoint[], window = 3): Trend | null {
  const p = points.map((x) => ({ d: x.date ?? '', v: Number(x.unit_price) })).filter((x) => Number.isFinite(x.v) && x.v > 0)
    .sort((a, b) => b.d.localeCompare(a.d));
  if (!p.length) return null;
  const v = p.map((x) => x.v);
  const recent = v.slice(0, window), prev = v.slice(window, window * 2);
  const recentAvg = recent.length ? avg(recent) : null, prevAvg = prev.length ? avg(prev) : null;
  return {
    n: v.length, last: v[0], avg: avg(v), min: Math.min(...v), max: Math.max(...v), recentAvg, prevAvg,
    changePct: recentAvg !== null && prevAvg !== null && recent.length === window && prevAvg > 0 ? ((recentAvg - prevAvg) / prevAvg) * 100 : null,
  };
}

/** Same material = same stock code, else the same trimmed lower-case description; prices compare only in the same unit and currency. */
export const priceKey = (x: PricePoint) => [(x.stock_code ?? '').trim() || (x.description ?? '').trim().toLowerCase(), x.unit ?? '', x.currency ?? ''].join('|');

/** Groups purchases by material, unit and currency and computes the trend of each group; most purchases first. */
export function priceTrends<T extends PricePoint>(rows: T[], window = 3): { key: string; sample: T; trend: Trend }[] {
  const g = new Map<string, T[]>();
  for (const r of rows) { const k = priceKey(r); g.set(k, [...(g.get(k) ?? []), r]); }
  return [...g.entries()].flatMap(([key, rs]) => { const trend = priceTrend(rs, window); return trend ? [{ key, sample: [...rs].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0], trend }] : []; })
    .sort((a, b) => b.trend.n - a.trend.n || a.key.localeCompare(b.key));
}
