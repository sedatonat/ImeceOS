/** Earned value per cost code / WPS. Pure functions, no imports (unit-tested in tests/evm.test.mjs).
 *  Baseline for PV: the WPS forecast start/end month and curve (fin_forecast). With no curve it is linear. */

export type EvmInput = {
  bac: number;                 // budget at completion = revised budget
  ac: number;                  // actual cost to date
  pct: number | null;          // physical % complete (0–100); null = not reported
  start: string | null;        // planned start month YYYY-MM
  end: string | null;          // planned finish month YYYY-MM
  curve?: string | null;       // linear | front | back | bell (manual → linear)
  asOf: string;                // status month YYYY-MM
};
export type Evm = {
  bac: number; pv: number | null; ev: number | null; ac: number;
  cpi: number | null; spi: number | null; cv: number | null; sv: number | null;
  eac: number | null; etc: number | null; tcpi: number | null;
};

const addM = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
export function months(a: string, b: string) { const out: string[] = []; let m = a; for (let i = 0; m <= b && i < 240; i++) { out.push(m); m = addM(m, 1); } return out; }

/** Share of the budget planned to be spent up to and including asOf (0–1). Null without planned dates. */
export function plannedFraction(start: string | null, end: string | null, asOf: string, curve?: string | null): number | null {
  if (!start || !end) return null;
  const ms = months(start, end < start ? start : end); const n = ms.length;
  const c = curve === 'front' || curve === 'back' || curve === 'bell' ? curve : 'linear';
  const w = ms.map((_, i) => (c === 'front' ? n - i : c === 'back' ? i + 1 : c === 'bell' ? Math.sin((Math.PI * (i + 0.5)) / n) : 1));
  const tot = w.reduce((a, x) => a + x, 0) || 1;
  return ms.reduce((a, m, i) => a + (m <= asOf ? w[i] : 0), 0) / tot;
}

const div = (a: number | null, b: number | null) => (a === null || b === null || !b ? null : a / b);

export function evm(x: EvmInput): Evm {
  const bac = Number(x.bac) || 0, ac = Number(x.ac) || 0;
  const f = plannedFraction(x.start, x.end, x.asOf, x.curve);
  const pv = f === null ? null : bac * f;
  const ev = x.pct === null || x.pct === undefined || !Number.isFinite(Number(x.pct)) ? null : bac * Math.min(Math.max(Number(x.pct), 0), 100) / 100;
  const cpi = ac > 0 ? div(ev, ac) : null;
  const spi = div(ev, pv);
  const eac = cpi && cpi > 0 ? bac / cpi : null;                 // CPI method: AC + (BAC − EV) / CPI
  const left = bac - ac;
  return {
    bac, pv, ev, ac, cpi, spi,
    cv: ev === null ? null : ev - ac,
    sv: ev === null || pv === null ? null : ev - pv,
    eac, etc: eac === null ? null : eac - ac,
    tcpi: ev === null || left <= 0 ? null : (bac - ev) / left,      // efficiency needed on the rest to finish on budget
  };
}

/** Sums rows (BAC, PV, EV, AC) and recomputes the indices. PV / EV only add rows that have them. */
export function evmTotal(rows: Evm[]): Evm {
  const s = (k: 'pv' | 'ev') => { const xs = rows.map((r) => r[k]).filter((v): v is number => v !== null); return xs.length ? xs.reduce((a, b) => a + b, 0) : null; };
  const bac = rows.reduce((a, r) => a + r.bac, 0), ac = rows.reduce((a, r) => a + r.ac, 0), pv = s('pv'), ev = s('ev');
  const cpi = ac > 0 ? div(ev, ac) : null, spi = div(ev, pv), eac = cpi && cpi > 0 ? bac / cpi : null, left = bac - ac;
  return { bac, pv, ev, ac, cpi, spi, cv: ev === null ? null : ev - ac, sv: ev === null || pv === null ? null : ev - pv, eac, etc: eac === null ? null : eac - ac, tcpi: ev === null || left <= 0 ? null : (bac - ev) / left };
}

/** Alert flags: an index below its threshold. Null index = no alert. */
export const evmFlags = (e: Evm, cpiMin = 0.9, spiMin = 0.9) => ({ cpi: e.cpi !== null && e.cpi < cpiMin, spi: e.spi !== null && e.spi < spiMin });
