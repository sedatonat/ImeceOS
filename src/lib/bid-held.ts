// Did the bid hold? What one unit was to cost, and what it really costs (0166). Plain functions, no database.
import { isPriced, searchWords, totalsOf, unitCost, type Item, type Rates } from './tender';
import { L } from './tx';

export type Actual = { item_id: string; unit_cost: number; qty: number | null; source: string; note: string | null; on_day: string };
export type HeldRow = { item: Item; bid: number; real: number | null; qty: number; pct: number | null; effect: number | null; state: 'dearer' | 'cheaper' | 'held' | 'open' };
export const ACTUAL_SOURCE = L({ orders: 'Our orders', bills: 'Bills of the subcontractor', site: 'Counted on site', typed: 'Entered by hand' }) as Record<string, string>;
const cents = (v: number) => Math.round(v * 100) / 100;

/** Line by line; `effect`: money more than the bid expected for the quantity that is really built. Within 3 % a line counts as held. */
export function heldRows(items: Item[], actuals: Actual[], rates: Rates) {
  const by = new Map(actuals.map((a) => [a.item_id, a]));
  const rows: HeldRow[] = items.filter(isPriced).map((item) => {
    const a = by.get(item.id), bid = unitCost(item, rates), real = a ? Number(a.unit_cost) : null, qty = Number(a?.qty ?? item.qty), pct = real === null || !bid ? null : Math.round((real / bid - 1) * 1000) / 10;
    return { item, bid, real, qty, pct, effect: real === null ? null : cents((real - bid) * qty), state: pct === null ? 'open' : pct > 3 ? 'dearer' : pct < -3 ? 'cheaper' : 'held' };
  });
  const whole = rows.reduce((a, r) => a + r.bid * Number(r.item.qty), 0), seen = rows.filter((r) => r.real !== null);
  return { rows: rows.sort((a, b) => Math.abs(b.effect ?? 0) - Math.abs(a.effect ?? 0) || b.bid * Number(b.item.qty) - a.bid * Number(a.item.qty) || a.item.sort - b.item.sort), known: seen.length, covered: whole ? (seen.reduce((a, r) => a + r.bid * Number(r.item.qty), 0) / whole) * 100 : 0, effect: cents(seen.reduce((a, r) => a + (r.effect ?? 0), 0)) };
}
/** Margin of a priced bill in per cent of the offer. */
export const bidMargin = (items: Item[], rates: Rates) => { const t = totalsOf(items, rates); return t.bid > 0 ? (t.profit / t.bid) * 100 : null; };
export const margin = (revenue: number | null | undefined, cost: number | null | undefined) => (revenue && cost !== null && cost !== undefined ? ((Number(revenue) - Number(cost)) / Number(revenue)) * 100 : null);

export type Earlier = { title: string; what: string; unit: string | null; bid: number; real: number; pct: number };
/** Lines of earlier bids that look like this one and whose real cost is known: same unit, and the same work item or the same first words. */
export function earlierLike(item: Pick<Item, 'description' | 'unit' | 'work_code'>, known: { title: string; item: Item; rates: Rates; real: number }[]): Earlier[] {
  const plain = (s: string | null | undefined) => (s ?? '').toLocaleLowerCase('tr').trim(), words = plain(searchWords(item.description)).split(' ').filter(Boolean);
  return known.filter((k) => plain(k.item.unit) === plain(item.unit) && ((!!item.work_code && k.item.work_code === item.work_code) || (words.length > 0 && words.every((w) => plain(k.item.description).includes(w)))))
    .map((k) => { const bid = unitCost(k.item, k.rates); return { title: k.title, what: k.item.description, unit: k.item.unit, bid, real: k.real, pct: bid ? Math.round((k.real / bid - 1) * 1000) / 10 : 0 }; }).filter((k) => k.bid > 0);
}
