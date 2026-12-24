import { istDay } from './day';
// QC hold (inspection pending) on received stock: pure calculations, mirrored by the views in migration 0083.

export type HoldStatus = 'pending' | 'released' | 'rejected';
export type Hold = { status: HoldStatus | string; qty: number | string; rejected_qty?: number | string | null; disposed?: boolean | null };

/** Quantity that is not free: the whole pending hold, or the rejected part until it is disposed (returned / scrapped). */
export function blockedQty(h: Hold): number {
  if (h.status === 'pending') return Math.max(0, Number(h.qty) || 0);
  if (h.status === 'rejected' && !h.disposed) return Math.max(0, Number(h.rejected_qty) || 0);
  return 0;
}

/** Free stock = physical balance − blocked, never below zero; blocked shown is capped at the balance. */
export function splitBalance(balance: number, blocked: number): { held: number; free: number } {
  const b = Math.max(0, balance);
  const h = Math.min(Math.max(0, blocked), b);
  return { held: h, free: b - h };
}

/** Release / reject split as the database stores it: rejecting more than the hold, or nothing, rejects the whole hold. */
export function decide(qty: number, status: 'released' | 'rejected', rejectQty?: number | null): { released: number; rejected: number } {
  if (status === 'released') return { released: qty, rejected: 0 };
  const r = rejectQty && rejectQty > 0 && rejectQty <= qty ? rejectQty : qty;
  return { released: qty - r, rejected: r };
}

/** Whole days between the hold date and today (or the decision date); dates as YYYY-MM-DD. */
export function ageDays(heldAt: string, today: string, decidedAt?: string | null): number {
  const end = (decidedAt ?? today).slice(0, 10);
  const d = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${istDay(heldAt)}T00:00:00Z`)) / 86400000;
  return Number.isFinite(d) ? Math.max(0, Math.round(d)) : 0;
}

/** Tone for the age of a pending hold: up to 2 days fine, 3–7 watch, more than 7 late. */
export const ageTone = (days: number): 'ok' | 'warn' | 'danger' => (days <= 2 ? 'ok' : days <= 7 ? 'warn' : 'danger');
