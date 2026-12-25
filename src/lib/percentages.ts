// One project has several percentages, all of them right: each is a part of another whole. Plain functions, no database.
export type PctKey = 'time' | 'plan' | 'done' | 'earned' | 'billed' | 'subs' | 'spent';
export type Pcts = Record<PctKey, number | null>;
export type Reading = { k: 'behind' | 'ahead' | 'unbilled' | 'overbilled' | 'subs_ahead' | 'cost_ahead' | 'cost_behind'; points: number; amount: number | null; bad: boolean };

/** A share in per cent, one decimal; nothing without a whole. More than the whole stays visible (105 %). */
export const share = (part: number | null | undefined, whole: number | null | undefined) => (part === null || part === undefined || !whole || whole <= 0 ? null : Math.round((part / whole) * 1000) / 10);
/** Days gone of the contract period, 0–100. */
export function timePassed(start: string | null | undefined, end: string | null | undefined, today: string, granted = 0) {
  if (!start || !end) return null;
  const a = Date.parse(start), b = Date.parse(end) + granted * 864e5, t = Date.parse(today);
  return b <= a ? null : Math.round(Math.min(1, Math.max(0, (t - a) / (b - a))) * 1000) / 10;
}
/** What the gaps between the figures say. Small gaps are normal: a bill follows the work by weeks. */
export function readings(p: Pcts, whole: { contract: number; cost: number }): Reading[] {
  const out: Reading[] = [], gap = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.round((a - b) * 10) / 10), r = (v: number) => Math.round(Math.abs(v) * 10) / 10;
  const late = gap(p.plan ?? p.time, p.done), bill = gap(p.done, p.billed), subs = gap(p.subs, p.done), cost = gap(p.spent, p.earned ?? p.done);
  if (late !== null && Math.abs(late) >= 5) out.push({ k: late > 0 ? 'behind' : 'ahead', points: r(late), amount: null, bad: late > 0 });
  if (bill !== null && Math.abs(bill) >= 5) out.push({ k: bill > 0 ? 'unbilled' : 'overbilled', points: r(bill), amount: whole.contract ? Math.round(whole.contract * Math.abs(bill)) / 100 : null, bad: true });
  if (subs !== null && subs >= 10) out.push({ k: 'subs_ahead', points: r(subs), amount: null, bad: true });
  if (cost !== null && Math.abs(cost) >= 5) out.push({ k: cost > 0 ? 'cost_ahead' : 'cost_behind', points: r(cost), amount: whole.cost ? Math.round(whole.cost * Math.abs(cost)) / 100 : null, bad: cost > 0 });
  return out;
}
