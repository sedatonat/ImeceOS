// Expiry (use-by) helpers for W3-11: FEFO order, 30/60/90-day buckets, shelf life against project end.
// Mirrors v_wh_expiring and wh_expiry_issue_guard (migration 0094). Pure functions: no imports.

export type Lot = { expiry_date?: string | null; [k: string]: unknown };
export type ExpiryBucket = 'expired' | '30' | '60' | '90' | 'later';

/** First expired, first out: earliest expiry first; lots without a date go last. Stable for equal dates. */
export function fefoOrder<T extends Lot>(lots: T[]): T[] {
  return lots.map((l, i) => ({ l, i })).sort((a, b) => {
    const x = a.l.expiry_date || '', y = b.l.expiry_date || '';
    if (x === y) return a.i - b.i;
    if (!x) return 1;
    if (!y) return -1;
    return x < y ? -1 : 1;
  }).map((o) => o.l);
}

/** Days left → bucket: below 0 expired, 0–30, 31–60, 61–90, above 90 later. */
export function expiryBucket(daysLeft: number | null | undefined): ExpiryBucket {
  const d = Number(daysLeft);
  if (daysLeft === null || daysLeft === undefined || !Number.isFinite(d)) return 'later';
  if (d < 0) return 'expired';
  if (d <= 30) return '30';
  if (d <= 60) return '60';
  if (d <= 90) return '90';
  return 'later';
}

/** Warn on receipt when the material expires before the project ends (dates as yyyy-mm-dd). */
export function shelfLifeWarning(expiry: string | null | undefined, projectEnd: string | null | undefined): boolean {
  const e = String(expiry ?? '').slice(0, 10), p = String(projectEnd ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(e) && /^\d{4}-\d{2}-\d{2}$/.test(p) && e < p;
}

/** True when another lot of the same material expires earlier than the chosen one (FEFO warning on issue). */
export function earlierLotExists<T extends Lot>(chosen: T, lots: T[], sameMaterial: (a: T, b: T) => boolean): boolean {
  const c = chosen.expiry_date;
  return lots.some((l) => l !== chosen && sameMaterial(l, chosen) && !!l.expiry_date && (!c || l.expiry_date < c));
}
