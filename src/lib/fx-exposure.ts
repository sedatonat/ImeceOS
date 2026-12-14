/** FX exposure of open PO commitments (not yet invoiced) against the project currency. Rates are TRY per 1 unit. */
export type Commit = { project: string; projectCur: string; currency: string; open: number };
export type ExpRow = { project: string; projectCur: string; currency: string; open: number; inProject: number | null; up: number | null; down: number | null; missingRate: boolean };

export function toTry(amount: number, cur: string, rates: Map<string, number>) {
  if (cur === 'TRY') return amount;
  const r = rates.get(cur); return r ? amount * r : null;
}
export function convert(amount: number, from: string, to: string, rates: Map<string, number>) {
  if (from === to) return amount;
  const t = toTry(amount, from, rates); if (t === null) return null;
  if (to === 'TRY') return t;
  const r = rates.get(to); return r ? t / r : null;
}

/** Grouped by project + currency. Sensitivity: the commitment currency moves ±pct against the project currency. Same-currency rows carry no FX risk (0). */
export function fxExposure(rows: Commit[], rates: Map<string, number>, pct = 10): ExpRow[] {
  const g = new Map<string, Commit>();
  for (const r of rows) {
    if (!(Number(r.open) > 0)) continue;
    const k = `${r.project}|${r.currency}`; const c = g.get(k);
    if (c) c.open += Number(r.open); else g.set(k, { ...r, open: Number(r.open) });
  }
  return Array.from(g.values()).map((c) => {
    const v = convert(c.open, c.currency, c.projectCur, rates);
    const same = c.currency === c.projectCur;
    return { ...c, inProject: v, up: v === null ? null : same ? 0 : (v * pct) / 100, down: v === null ? null : same ? 0 : (-v * pct) / 100, missingRate: v === null };
  }).sort((a, b) => a.project.localeCompare(b.project) || a.currency.localeCompare(b.currency));
}
