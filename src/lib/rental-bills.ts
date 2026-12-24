// Invoices of rental firms against our own daily slips (0148). Pure helpers, no database access.
import { money } from './accounting';
import { BASIS, periodLabel } from './equipment';
import { fmtDay, fmtNum } from './format';
import { L, tx } from './tx';

export type Due = { rental_id: string; vendor_id: string; project_id: string | null; days: number; month_days: number; work_h: number; idle_h: number; down_h: number; down_days: number; slips: number; no_slip: number; extra_days: number; due: number };
export type Rental = { id: string; number: string; description: string | null; asset_id: string | null; vendor_id: string; project_id: string | null; rate: number; rate_basis: string; currency: string; standby_pct: number };
export type BillStatus = 'open' | 'agreed' | 'objected';
export type BillLine = { bill_id: string; rental_id: string; amount: number; accepted: number; reason: string | null; due_amount: number | null; objected: number };
export type Bill = {
  id: string; vendor_id: string; project_id: string | null; period: string; invoice_id: string | null; invoice_no: string; invoice_date: string; received_on: string; due_date: string | null; object_by: string;
  currency: string; amount: number; vat_pct: number; status: BillStatus; objected: number; claim_id: string | null; note: string | null; created_at: string; lines: BillLine[];
};
export const BILL_STATUS: Record<BillStatus, string> = L({ open: 'To decide', agreed: 'The invoice is right', objected: 'Objected' });

/** What an invoice asks above our own count; less than one unit of money is rounding. The database decides by the same rule (eq_rental_decide). */
export const tooMuch = (asked: number, count: number, accepted = 0) => { const d = Math.round((asked - Math.max(count, 0) - accepted) * 100) / 100; return d < 1 ? 0 : d; };
/** What other invoices of the month already took for a machine: the same days are not paid twice (eq_rental_taken). */
export const taken = (bills: Bill[], rental: string, period: string, me?: Bill) => bills
  .filter((b) => b.period === period && b.id !== me?.id && (!me || b.status !== 'open' || b.received_on < me.received_on || (b.received_on === me.received_on && b.created_at < me.created_at)))
  .flatMap((b) => b.lines).filter((l) => l.rental_id === rental).reduce((a, l) => a + l.amount - l.objected - l.accepted, 0);

export type Checked = BillLine & { count: number; over: number };
/** A decided invoice keeps the count of that day; an open one is counted again each time. */
export const check = (b: Bill, dues: Due[], bills: Bill[]): Checked[] => b.lines.map((l) => {
  const count = b.status !== 'open' && l.due_amount !== null ? l.due_amount : Math.max((dues.find((d) => d.rental_id === l.rental_id)?.due ?? 0) - taken(bills, l.rental_id, b.period, b), 0);
  return { ...l, count, over: b.status === 'open' ? tooMuch(l.amount, count, l.accepted) : l.objected };
});

/** How our own count was reached, in one line. */
export function howCounted(basis: string, d?: Due): string {
  if (!d) return tx('not on hire in this month');
  const out = basis === 'HOUR' ? [tx('{n} hours at work', { n: fmtNum(d.work_h, 1) }), ...(d.idle_h ? [tx('{n} hours idle', { n: fmtNum(d.idle_h, 1) })] : [])] : [d.days === d.month_days ? tx('the whole month') : tx('{n} of {m} days', { n: d.days, m: d.month_days })];
  if (d.down_days && basis !== 'HOUR') out.push(tx('{n} days broken down', { n: fmtNum(d.down_days, 1) }));
  if (d.extra_days) out.push(tx('{n} days up to the minimum hire', { n: d.extra_days }));
  return out.join(', ');
}
export const rateText = (r: Rental) => `${fmtNum(r.rate, r.rate % 1 ? 2 : 0)} ${r.currency} / ${BASIS[r.rate_basis] ?? r.rate_basis}`;
/** On average less than two hours a day at work: better to send it back. */
export const hardlyUsed = (d?: Due) => !!d && d.slips >= 5 && d.work_h / d.slips < 2;

/** The objection in words, to send by registered e-mail, notary or registered letter. */
export const objection = (b: Bill, firm: string, lines: { name: string; asked: number; count: number; accepted: number; over: number; how: string }[], days: number) => [
  tx('To {firm}', { firm }), '',
  tx('Your invoice {no} of {d}, received on {r}, asks for {a} for equipment hire in {m}.', { no: b.invoice_no, d: fmtDay(b.invoice_date), r: fmtDay(b.received_on), a: `${money(b.amount)} ${b.currency}`, m: periodLabel(b.period) }),
  tx('By the daily slips of our sites {o} of it is not due. We object to this part of the invoice within the legal period of {n} days (Turkish Commercial Code, article 21/2).', { o: `${money(lines.reduce((a, l) => a + l.over, 0))} ${b.currency}`, n: days }), '',
  ...lines.filter((l) => l.over > 0).map((l) => `- ${l.name}: ${tx('asked {a}, by our slips {c} ({h}), objected {o}', { a: money(l.asked), c: money(l.count + l.accepted), h: l.how, o: money(l.over) })}`), '',
  tx('Please send a corrected invoice or a credit note for the difference. The daily slips are enclosed.'),
].join('\n');
