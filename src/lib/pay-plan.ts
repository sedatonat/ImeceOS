import { tx } from './tx';

type Order = { total: number; advance_pct?: number | string | null; delivery_date?: string | null };
export type PayLine = { description: string; amount: number; due_date: string | null };
const round = (n: number) => Math.round(n * 100) / 100;
const later = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

/** Days of credit in the free text a supplier card carries ("30 gün vadeli", "60 days net"); null when it names none. */
export const creditDays = (terms?: string | null) => { const m = /(\d{1,3})\s*(gün|gun|day|d\b)/i.exec(terms ?? ''); return m ? Number(m[1]) : null; };

/**
 * The payment plan of an order that has none, so that sending does not stop on it: the advance (if the order names one) today, the rest
 * after delivery and the supplier's days of credit. Without a delivery day or days of credit the rest carries no date: we do not guess one.
 */
export function firstPlan(o: Order, terms: string | null | undefined, today: string): PayLine[] {
  const adv = round((o.total * Math.min(Math.max(Number(o.advance_pct) || 0, 0), 100)) / 100), rest = round(o.total - adv), days = creditDays(terms);
  const due = o.delivery_date || days !== null ? later(o.delivery_date ?? today, days ?? 0) : null;
  return [
    ...(adv > 0 ? [{ description: tx('Advance'), amount: adv, due_date: today }] : []),
    ...(rest > 0 ? [{ description: adv > 0 ? tx('Balance') : tx('Full payment'), amount: rest, due_date: due }] : []),
  ];
}

/** The one line of a plan nobody split, in either language. */
export const isWhole = (l: { description: string }) => ['Full payment', 'Tam ödeme'].includes(l.description);
/** The names the site writes by itself, in the language of the reader; a name somebody typed stays as it is. */
export const planName = (d: string | null) => {
  const own = [['Full payment', 'Tam ödeme'], ['Advance', 'Avans'], ['Balance', 'Bakiye']].find((pair) => pair.includes(d ?? ''));
  return own ? { 'Full payment': tx('Full payment'), Advance: tx('Advance'), Balance: tx('Balance') }[own[0]]! : d;
};
