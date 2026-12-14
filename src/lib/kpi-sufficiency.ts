/** Data sufficiency per KPI: sample size n and a minimum below which no target status is given. Pure. */
export const DEFAULT_MIN_N = 5;

/** Minimum n per KPI when no target row sets one (0095). DREV counts lines, so it needs a larger sample than per-document KPIs. */
export const MIN_N_BY_CODE: Record<string, number> = { DREV: 10, INVAPP: 5, POACK: 5 };
export const defaultMinN = (code: string) => MIN_N_BY_CODE[code] ?? DEFAULT_MIN_N;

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
