import { dayDiff } from './claims';
import { L } from './tx';

// Property (0146): pure calculations, no I/O.

export type State = 'for_sale' | 'for_rent' | 'held' | 'leaving' | 'rented' | 'sold' | 'own' | 'landowner';
export const STATES: State[] = ['for_sale', 'for_rent', 'held', 'leaving', 'rented', 'sold', 'own', 'landowner'];
export const STATE_NAME: Record<State, string> = L({ for_sale: 'For sale', for_rent: 'For rent', held: 'Held', leaving: 'Tenant is leaving', rented: 'Rented out', sold: 'Sold', own: 'Own use', landowner: 'Landowner’s' });
export type BuildingKind = 'housing' | 'office' | 'retail' | 'warehouse' | 'mixed';
export const BUILDING_KIND: Record<BuildingKind, string> = L({ housing: 'Housing', office: 'Offices', retail: 'Shops', warehouse: 'Warehouses', mixed: 'Mixed use' });
export type UnitKind = 'flat' | 'office' | 'shop' | 'warehouse' | 'parking' | 'other';
export const UNIT_KIND: Record<UnitKind, string> = L({ flat: 'Flat', office: 'Office', shop: 'Shop', warehouse: 'Warehouse space', parking: 'Parking space', other: 'Other' });
export type DueKind = 'down' | 'instalment' | 'interim' | 'delivery' | 'loan' | 'rent' | 'deposit' | 'other';
export const DUE_KIND: Record<DueKind, string> = L({ down: 'Down payment', instalment: 'Instalment', interim: 'Interim payment', delivery: 'At handover', loan: 'Bank loan', rent: 'Rent payment', deposit: 'Deposit', other: 'Single payment' });
export type Method = 'transfer' | 'cash' | 'card' | 'cheque' | 'loan' | 'offset';
export const METHOD: Record<Method, string> = L({ transfer: 'Bank transfer', cash: 'Paid in cash', card: 'Card', cheque: 'Cheque', loan: 'Bank loan', offset: 'Taken off a progress payment' });

export type Building = { id: string; name: string; kind: BuildingKind; place: string | null; country: string; currency: string; project_id: string | null; occupancy_on: string | null; manager_id: string | null; note: string | null; is_active: boolean };
export type Unit = { id: string; building_id: string; block: string; floor: number; code: string; kind: UnitKind; layout: string | null; gross_m2: number | null; net_m2: number | null; side: 'ours' | 'landowner'; offer: 'sale' | 'rent' | 'none'; list_price: number | null; list_rent: number | null; free_since: string | null; note: string | null };
export type BoardRow = { unit_id: string; building_id: string; state: State; sale_id: string | null; lease_id: string | null; hold_id: string | null; who: string | null; until_on: string | null; since: string | null; done: 'deed' | 'keys' | null };
export type Deal = {
  id: string; unit_id: string; kind: 'sale' | 'lease'; number: string; person: string; phone: string | null; email: string | null; party_id: string | null; vendor_id: string | null; signed_on: string; amount: number; currency: string; vat_pct: number; seller_id: string | null; note: string | null;
  list_amount: number | null; allowed_by: string | null; prepaid: boolean; promised_on: string | null; handed_on: string | null; deed_on: string | null; start_on: string | null; end_on: string | null; pay_day: number | null; deposit: number | null; deposit_by: 'cash' | 'letter' | null;
  raise_by: 'cpi' | 'fixed' | 'none' | null; raise_pct: number | null; raised_on: string | null; notice_on: string | null; leave_on: string | null; status: 'active' | 'ended' | 'cancelled'; closed_on: string | null; close_reason: string | null; refund: number | null; refund_by: string | null; refunded_on: string | null;
};
export type Money = { deal_id: string; total: number; due_now: number; received: number; late: number; late_since: string | null; late_n: number; next_on: string | null; next_amount: number | null; last_on: string | null; in_week: number; in_month: number; month_n: number };
export type Line = { id: string; kind: DueKind; due_on: string; period: string | null; amount: number; open: number; invoice_id: string | null; invoice_no: string | null; invoice_status: string | null; claim_id: string | null; claim_status: string | null };
export type Rate = { country: string; month: string; pct: number; source: string | null };
export type Settings = { max_discount: number; hold_days: number; withdraw_days: number; delivery_months: number; refund_days: number; deposit_months: number; keep_steps: [number, number][]; books_from: string | null; cash_account_id: string | null };
export const DEFAULTS: Settings = { max_discount: 5, hold_days: 7, withdraw_days: 14, delivery_months: 48, refund_days: 180, deposit_months: 3, keep_steps: [[3, 2], [6, 4], [12, 6], [24, 8]], books_from: null, cash_account_id: null };

/** The same day n months later; the 31st becomes the last day of a shorter month. */
export function monthsLater(day: string, n: number): string {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number), last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
export const unitName = (u: Pick<Unit, 'block' | 'code'>) => [u.block, u.code].filter(Boolean).join('-');
const byName = (a: string, b: string) => a.localeCompare(b, 'tr', { numeric: true });
export type Block = { block: string; floors: { floor: number; units: Unit[] }[] };
/** The front of a building: blocks side by side, the top floor first. */
export function facade(units: Unit[]): Block[] {
  const blocks = [...new Set(units.map((u) => u.block))].sort(byName);
  return blocks.map((block) => {
    const mine = units.filter((u) => u.block === block);
    return { block, floors: [...new Set(mine.map((u) => u.floor))].sort((a, b) => b - a).map((floor) => ({ floor, units: mine.filter((u) => u.floor === floor).sort((a, b) => byName(a.code, b.code)) })) };
  });
}

export type PlanRow = { kind: DueKind; due_on: string; amount: number };
export type PlanAsk = { price: number; signed: string; down: number; months: number; loan: number; delivery: number; deliveryOn: string | null };
/** A payment plan in percentages of the price. Amounts are rounded to hundreds; what is left over goes into the last row, so it always adds up. */
export function makePlan({ price, signed, down, months, loan, delivery, deliveryOn }: PlanAsk): PlanRow[] {
  if (!(price > 0)) return [];
  const unit = price >= 1e5 ? 100 : 0.01, part = (pct: number) => Math.round((Math.round((price * Math.max(0, pct)) / 100 / unit) * unit) * 100) / 100, rows: PlanRow[] = [];
  const hand = deliveryOn && deliveryOn > signed ? deliveryOn : null, atHand = hand ? delivery : 0, rest = Math.max(0, 100 - down - loan - atHand);
  if (down > 0) rows.push({ kind: 'down', due_on: signed, amount: part(down) });
  if (loan > 0) rows.push({ kind: 'loan', due_on: monthsLater(signed, 1), amount: part(loan) });
  if (rest > 0) for (let i = 1, n = Math.max(1, Math.round(months)); i <= n; i++) rows.push({ kind: months > 0 ? 'instalment' : 'other', due_on: monthsLater(signed, i), amount: part(rest / n) });
  if (atHand > 0) rows.push({ kind: 'delivery', due_on: hand!, amount: part(atHand) });
  rows.sort((a, b) => a.due_on.localeCompare(b.due_on));
  if (rows.length) rows[rows.length - 1].amount += Math.round((price - rows.reduce((a, r) => a + r.amount, 0)) * 100) / 100;
  return rows.filter((r) => r.amount > 0);
}
/** Whole months from the signing until the month before the handover, for "pay until the keys". */
export const monthsUntil = (signed: string, hand: string) => { let n = 0; while (n < 120 && monthsLater(signed, n + 1) < hand) n++; return n; };

/** What goes back to a buyer who gives up: everything in the first days (or when the building was finished), later what was paid less a share of the price that grows with the months. */
export function giveBack(o: { price: number; received: number; signed: string; on: string; prepaid: boolean; set: Pick<Settings, 'withdraw_days' | 'keep_steps'> }): { refund: number; keep: number; pct: number; free: boolean } {
  const free = o.prepaid && dayDiff(o.signed, o.on) <= o.set.withdraw_days;
  if (!o.prepaid || free || !o.set.keep_steps.length) return { refund: o.received, keep: 0, pct: 0, free };
  const steps = [...o.set.keep_steps].sort((a, b) => a[0] - b[0]), pct = (steps.find(([m]) => o.on <= monthsLater(o.signed, m)) ?? steps[steps.length - 1])[1], keep = Math.min(o.received, Math.round((o.price * pct) / 100));
  return { refund: Math.round((o.received - keep) * 100) / 100, keep, pct, free: false };
}

/** The highest raise the law allows in that month; `exact` is false while the month is not published and the last known one is shown. */
export function capFor(rates: Rate[], country: string, day: string): { pct: number; month: string; exact: boolean } | null {
  const m = `${day.slice(0, 7)}-01`, r = rates.filter((x) => x.country === country && x.month <= m).sort((a, b) => b.month.localeCompare(a.month))[0];
  return r ? { pct: Number(r.pct), month: r.month, exact: r.month === m } : null;
}
/** The next day the rent may change: a year after the last change. */
export const nextRaise = (d: Pick<Deal, 'start_on' | 'raised_on' | 'raise_by' | 'status'>) => (d.status !== 'active' || d.raise_by === 'none' || !d.start_on ? null : monthsLater(d.raised_on ?? d.start_on, 12));
/** After five years a tenant and an owner may go back to the market rent. */
export const fiveYears = (d: Pick<Deal, 'start_on'>, on: string) => !!d.start_on && monthsLater(d.start_on, 60) <= on;
export const raisePct = (from: number, to: number) => (from > 0 ? Math.round((to / from - 1) * 10000) / 100 : 0);

export type SaleStep = 'cancelled' | 'late' | 'deed_due' | 'done' | 'paying';
/** Where a sale stands. Paid in full (a bank loan counts as paid once the bank has paid) and still no deed is work for us, not for the buyer. */
export const saleStep = (d: Pick<Deal, 'status' | 'deed_on'>, m: Money | undefined): SaleStep => (d.status === 'cancelled' ? 'cancelled' : d.deed_on ? 'done' : m && m.late > 0.5 ? 'late' : !m || m.received >= m.total - 0.5 ? 'deed_due' : 'paying');
export const pctPaid = (m: Money | undefined) => (m && m.total > 0 ? Math.min(100, Math.floor((m.received / m.total) * 100)) : 0);

export type Expected = { month: string | null; kind: 'sale' | 'lease'; currency: string; amount: number; n: number };
/** Twelve months of one currency; what is late already stands apart. */
export function yearAhead(rows: Expected[], currency: string, from: string) {
  const mine = rows.filter((r) => r.currency === currency), sum = (l: Expected[], k: Expected['kind']) => l.filter((r) => r.kind === k).reduce((a, r) => a + Number(r.amount), 0);
  const months = Array.from({ length: 12 }, (_, i) => monthsLater(`${from.slice(0, 7)}-01`, i)), last = months[11];
  return { late: mine.filter((r) => !r.month).reduce((a, r) => a + Number(r.amount), 0), later: mine.filter((r) => r.month && r.month > last).reduce((a, r) => a + Number(r.amount), 0),
    months: months.map((m) => { const l = mine.filter((r) => r.month === m); return { month: m, sale: sum(l, 'sale'), lease: sum(l, 'lease') }; }) };
}
