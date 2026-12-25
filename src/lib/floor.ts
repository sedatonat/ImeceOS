// The lowest price of what is left to sell (0169): the expected cost and the profit wanted, less what is sold already, spread over the rest.
import { monthsUntil } from './property';

export type Floor = { building_id: string; share_pct: number | null; cost: number | null; land: number; other: number; sell_pct: number; margin_pct: number; month_cost: number; last_sale: string | null; note: string | null; updated_by: string | null; updated_at: string };
export type FloorFacts = {
  building_id: string; project_id: string | null; currency: string; sold: number; sold_amount: number; sold_list: number; sold_m2: number; left_n: number; held: number; left_list: number; left_m2: number; no_price: number;
  new_n: number; new_amount: number; new_m2: number; forecasts: { month: string; eac: number }[] | null;
};
/** paid = what is sold covers cost and profit · free = it covers the cost · ok = room under the list prices · tight = under 5 % · below = the list prices do not bring it. */
export type FloorState = 'paid' | 'free' | 'ok' | 'tight' | 'below';
export type FloorAnswer = {
  building: number; months: number; waiting: number; cost: number; profit: number; must: number; goal: number; bare: number; goalRate: number; bareRate: number; room: number; state: FloorState; atList: number; atListPct: number | null; month: string | null;
  /** What the change of the last forecast did to what is left. */
  moved: { from: string; cost: number; goal: number } | null;
};

/** `rate` turns the lira of the forecast into the currency of the building. Null when the cost of the building is not known. */
export function floorOf(f: Floor, x: FloorFacts, rate: number, today: string): FloorAnswer | null {
  const [now, before] = x.forecasts ?? [], building = f.share_pct !== null ? (now ? Number(now.eac) * rate * f.share_pct / 100 : null) : f.cost;
  if (building === null) return null;
  const months = f.last_sale && f.last_sale > today ? monthsUntil(today, f.last_sale) + 1 : 0, waiting = f.month_cost * months, cost = building + f.land + f.other + waiting, keep = 1 - f.sell_pct / 100, profit = cost * f.margin_pct / 100;
  const must = (cost + profit) / keep, goal = must - x.sold_amount, bare = cost / keep - x.sold_amount, list = x.left_list, goalRate = list > 0 ? goal / list : 0, bareRate = list > 0 ? bare / list : 0, room = 1 - goalRate, atList = (x.sold_amount + list) * keep - cost;
  const state: FloorState = goal <= 0 ? 'paid' : bare <= 0 ? 'free' : goalRate > 1.0001 ? 'below' : room < 0.05 ? 'tight' : 'ok';
  const step = f.share_pct !== null && now && before ? (Number(now.eac) - Number(before.eac)) * rate * f.share_pct / 100 : 0;
  return { building, months, waiting, cost, profit, must, goal, bare, goalRate, bareRate, room, state, atList, atListPct: cost > 0 ? atList / cost * 100 : null, month: f.share_pct !== null && now ? now.month : null,
    moved: step && before ? { from: before.month, cost: step, goal: step * (1 + f.margin_pct / 100) / keep } : null };
}

/** Rounded up to four figures, so that nobody argues about the last lira: 9,213,455 → 9,214,000. */
export function roundUp(v: number): number {
  if (v <= 0) return 0;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 3);
  return Math.ceil(Math.round(v * 100) / 100 / step) * step;
}
/** The lowest price of one unit: its list price, lowered by the same part as all others. */
export const lowestOf = (list: number | null, rate: number): number | null => (list ? roundUp(list * Math.max(0, rate)) : null);

/** One unit goes for `price`: what the others have to bring then, as a part of their list prices. Null when it is the last one. */
export function restAfter(goal: number, leftList: number, unitList: number, price: number): { rest: number; rate: number | null } {
  const rest = goal - price, list = leftList - unitList;
  return { rest, rate: list > 0 ? rest / list : null };
}
