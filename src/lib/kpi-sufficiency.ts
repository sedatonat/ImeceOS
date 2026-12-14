/** Data sufficiency per KPI: sample size n and a minimum below which no target status is given. Pure. */
export const DEFAULT_MIN_N = 5;

/** n = records in the denominator (for day KPIs: records with a measured value). */
export const sampleSize = (r?: { den_count: number } | null) => (r ? Number(r.den_count) || 0 : 0);

export function sufficiency(n: number, minN?: number | null) {
  const min = minN === null || minN === undefined || !Number.isFinite(Number(minN)) ? DEFAULT_MIN_N : Math.max(0, Number(minN));
  return { n, min, ok: n >= min };
}

/** Target status only when the data is sufficient; otherwise "insufficient" (never "off target"). */
export function gatedRag<T>(status: T | null, n: number, minN?: number | null): T | 'insufficient' | null {
  return sufficiency(n, minN).ok ? status : 'insufficient';
}
