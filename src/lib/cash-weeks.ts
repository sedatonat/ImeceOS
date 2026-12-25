import { addDays, dayDiff } from './claims';
import { fmtNum } from './format';
import { L, tx } from './tx';

// The next thirteen weeks of money (0149): what is expected to come in and go out, read from the records where it already stands.
export const WEEKS = 13;
export const IN_KINDS = ['clients', 'next_billings', 'property', 'cheques_in', 'loan_in', 'partners_in', 'other_in'] as const;
export const OUT_KINDS = ['suppliers', 'subcontractors', 'orders', 'usual', 'payroll', 'taxes', 'expenses', 'cheques_out', 'letters', 'loans', 'bank_costs', 'partners_out', 'other_out'] as const;
export type CashKind = (typeof IN_KINDS)[number] | (typeof OUT_KINDS)[number];
export type Sure = 'known' | 'likely' | 'estimate';
export type Item = { item: string; kind: CashKind; project_id: string | null; who: string | null; ref: string | null; currency: string; amount: number; due_on: string; usual_on: string; plan_on: string; moved: boolean; held: boolean; sure: Sure; note: string | null; href: string | null };
export type CashAccount = { id: string; name: string; kind: string; currency: string; books: number; counted: number | null; on: string | null; since: number; opening: number };
export type Base = { today: string; accounts: CashAccount[]; floors: Record<string, number>; usual: Record<string, number> };
export type Week = { start: string; end: string; in: number; out: number; open: number; close: number; by: Partial<Record<CashKind, number>> };

export const CASH_KIND: Record<CashKind, string> = L({ clients: 'Clients: billed work', next_billings: 'Clients: bills still to come', property: 'Flats and rents', cheques_in: 'Cheques and notes in hand', loan_in: 'Loans still to be paid out', partners_in: 'Money from joint venture partners', other_in: 'Own lines, money in',
  suppliers: 'Supplier invoices', subcontractors: 'Subcontractor payments', orders: 'Orders without an invoice', usual: 'Usual purchases', payroll: 'Salaries', taxes: 'Taxes and premiums', expenses: 'Expense claims', cheques_out: 'Our cheques and notes', letters: 'Letters of credit', loans: 'Loan instalments', bank_costs: 'Commission of guarantee letters', partners_out: 'Money to joint venture partners', other_out: 'Own lines, money out' });
export const SURE: Record<Sure, string> = L({ known: 'Certain', likely: 'Likely', estimate: 'Estimate' });
/** Payments that can wait when both sides agree. A salary, a tax, a cheque and a fixed line such as a rent or a loan cannot. */
const canWait = (x: Item) => ['suppliers', 'subcontractors', 'orders', 'expenses'].includes(x.kind) || (x.kind === 'other_out' && x.sure !== 'known');
const BUYING: CashKind[] = ['suppliers', 'subcontractors', 'orders'];
/** Up to here the invoices are in the house; after it, an ordinary week of purchases is assumed. */
const KNOWN_WEEKS = 4;

export const mondayOf = (d: string) => addDays(d, -((new Date(`${d.slice(0, 10)}T00:00:00Z`).getUTCDay() + 6) % 7));
export const lastDay = (today: string) => addDays(mondayOf(today), WEEKS * 7 - 1);

export function weeksOf(items: Item[], base: Base, cur: string, estimates = true): Week[] {
  const first = mondayOf(base.today);
  const list: Week[] = Array.from({ length: WEEKS }, (_, i) => ({ start: addDays(first, i * 7), end: addDays(first, i * 7 + 6), in: 0, out: 0, open: 0, close: 0, by: {} }));
  for (const x of items) {
    if (x.currency !== cur || x.held || (!estimates && x.sure === 'estimate')) continue;
    const w = list[Math.floor(dayDiff(first, x.plan_on) / 7)];
    if (w) w.by[x.kind] = (w.by[x.kind] ?? 0) + x.amount;
  }
  if (estimates) for (const w of list.slice(KNOWN_WEEKS)) {
    const more = (base.usual[cur] ?? 0) + BUYING.reduce((a, k) => a + (w.by[k] ?? 0), 0);
    if (more > 0.5) w.by.usual = -more;
  }
  let run = base.accounts.reduce((a, x) => a + (x.currency === cur ? x.opening : 0), 0);
  for (const w of list) {
    w.open = run;
    for (const v of Object.values(w.by)) if (v > 0) w.in += v; else w.out -= v;
    run += w.in - w.out;
    w.close = run;
  }
  return list;
}
/** The currencies the company works with: those of its accounts first, then those of the forecast. */
export const currenciesOf = (base: Base, items: Item[]) => [...new Set([...base.accounts.map((a) => a.currency).sort((a, b) => Number(b === 'TRY') - Number(a === 'TRY') || a.localeCompare(b)), ...items.map((i) => i.currency)])];
export const lowestOf = (weeks: Week[]) => weeks.reduce((a, w) => (w.close < a.close ? w : a), weeks[0]);

/** The first stretch of weeks below the floor: where it starts, the first week after it (null: it lasts to the end) and how much is missing at its deepest point. */
export function shortage(weeks: Week[], floor: number): { from: number; until: number | null; need: number } | null {
  const from = weeks.findIndex((w) => w.close < floor - 0.5);
  if (from < 0) return null;
  let i = from, low = weeks[from].close;
  while (i < weeks.length && weeks[i].close < floor - 0.5) low = Math.min(low, weeks[i++].close);
  return { from, until: i < weeks.length ? i : null, need: floor - low };
}
export type Rescue = { late: Item[]; wait: { x: Item; enough: boolean }[]; to: string | null; spare: { currency: string; amount: number }[] };
/** What helps against a shortage: money that is late, payments that can wait until the account has recovered, and what other currencies can spare for the whole period. */
export function rescue(items: Item[], base: Base, cur: string, weeks: Week[], gap: { from: number; until: number | null; need: number }): Rescue {
  const mine = items.filter((x) => x.currency === cur && !x.held), end = weeks[gap.from].end;
  let sum = 0;
  // Those of the short week come first: they have to wait the least
  const back = (x: Item) => Math.floor(dayDiff(x.plan_on, end) / 7);
  const wait = gap.until === null ? [] : mine.filter((x) => x.amount < 0 && canWait(x) && x.plan_on <= end).sort((a, b) => back(a) - back(b) || a.amount - b.amount).map((x) => { const enough = sum >= gap.need; sum -= x.amount; return { x, enough }; }).filter((v, i) => !v.enough || i < 6).slice(0, 15);
  const late = mine.filter((x) => x.amount > 0 && x.sure !== 'estimate' && x.due_on <= end && x.plan_on > end).sort((a, b) => b.amount - a.amount).slice(0, 8);
  const spare = [...new Set(base.accounts.map((a) => a.currency))].filter((c) => c !== cur).map((c) => ({ currency: c, amount: Math.min(...weeksOf(items, base, c).map((w) => w.close)) - (base.floors[c] ?? 0) })).filter((s) => s.amount > 0);
  // Friday of the first week that stands on its feet again
  return { late, wait, to: gap.until === null ? null : addDays(weeks[gap.until].start, 4), spare };
}

/** One unit for a whole table, so that the columns stay narrow. */
export function unitOf(values: number[]): { by: number; name: string } {
  const top = Math.max(0, ...values.map(Math.abs));
  return top >= 1e7 ? { by: 1e6, name: tx('million') } : top >= 1e5 ? { by: 1e3, name: tx('thousand') } : { by: 1, name: '' };
}
/** 412.300.000 reads "412 million", 3.370.000 reads "3,4 million". */
export function shortMoney(v: number): string {
  const by = Math.abs(v) >= 1e6 ? 1e6 : Math.abs(v) >= 1e5 ? 1e3 : 1, x = v / by;
  return `${fmtNum(x, by === 1 || Math.abs(x) >= 100 ? 0 : 1)}${by === 1 ? '' : ` ${by === 1e6 ? tx('million') : tx('thousand')}`}`;
}
