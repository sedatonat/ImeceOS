import { addDays, dayDiff } from './claims';
import { L } from './tx';

// Camp, meals and shuttles (0144): pure calculations, no I/O.

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'night';
export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner', 'night'];
export const MEAL_NAME: Record<Meal, string> = L({ breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', night: 'Night meal' });
export type RoomKind = 'worker' | 'staff' | 'guest';
export const ROOM_KIND: Record<RoomKind, string> = L({ worker: 'Worker rooms', staff: 'Staff rooms', guest: 'Guest rooms' });
export type State = 'in' | 'booked' | 'away' | 'gone' | 'over';

export type Camp = { id: string; project_id: string; name: string; place: string | null; currency: string; caterer_id: string | null; pay_by: 'eaten' | 'ordered'; manager_id: string | null; is_active: boolean };
export type Fill = { camp_id: string; beds: number; closed: number; own: number; firms: number; booked: number; check_n: number };
export type Room = { id: string; camp_id: string; block: string; floor: number; code: string; beds: number; kind: RoomKind; closed: string | null };
export type Sleeper = { id: string; camp_id: string; room_id: string; room: string; bed: number; employee_id: string | null; vendor_id: string | null; person: string; reg_no: string | null; title: string | null; from_on: string; until_on: string | null; arrived_on: string | null; state: State; since: string };
export type Firm = { camp_id: string; vendor_id: string; beds: number; pays_beds: boolean; pays_empty: boolean; pays_meals: boolean };
export type Price = { camp_id: string; item: 'bed' | Meal; cost: number | null; charge: number | null };
export type MealRow = { day: string; meal: Meal; vendor_id: string | null; ordered: number | null; eaten: number | null };
export type MealMonth = { camp_id: string; month: string; meal: Meal; ordered: number | null; eaten: number | null; days: number };
export type Bill = { camp_id: string; month: string; invoice_no: string | null; breakfast: number | null; lunch: number | null; dinner: number | null; night: number | null; note: string | null };
export type FirmMonth = { vendor_id: string; people: number; nights: number; empty_nights: number; breakfast: number; lunch: number; dinner: number; night: number; amount: number };
export type Charge = { id: string; camp_id: string; vendor_id: string; month: string; nights: number; empty_nights: number; breakfast: number; lunch: number; dinner: number; night: number; amount: number; currency: string; claim_id: string | null; created_at: string };

/** A bed somebody should look at: the person has left the company, never came, or should have moved out. */
export const toCheck = (p: Sleeper, today: string) => p.state === 'gone' || p.state === 'over' || (p.state === 'booked' && p.from_on < addDays(today, -3));

export type Block = { block: string; floors: { floor: number; rooms: Room[] }[]; beds: number; taken: number };
/** Rooms by block and floor, the top floor first. */
export function blocks(rooms: Room[], people: Sleeper[]): Block[] {
  const taken = new Map<string, number>();
  for (const p of people) taken.set(p.room_id, (taken.get(p.room_id) ?? 0) + 1);
  const by = new Map<string, Room[]>();
  for (const r of rooms) by.set(r.block, [...(by.get(r.block) ?? []), r]);
  return [...by].sort(([a], [b]) => a.localeCompare(b, 'tr', { numeric: true })).map(([block, rs]) => ({
    block, beds: rs.reduce((a, r) => a + (r.closed ? 0 : r.beds), 0), taken: rs.reduce((a, r) => a + (taken.get(r.id) ?? 0), 0),
    floors: [...new Set(rs.map((r) => r.floor))].sort((a, b) => b - a).map((floor) => ({ floor, rooms: rs.filter((r) => r.floor === floor).sort((a, b) => a.code.localeCompare(b.code, 'tr', { numeric: true })) })),
  }));
}

const sunday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
/** What to order: the average of the last counted days of the same kind (Sundays apart), rounded up. Without a count yet, the people who sleep there. */
export function suggest(rows: MealRow[], day: string, meal: Meal, vendor: string | null, sleeping: number): number | null {
  const had = rows.filter((r) => r.meal === meal && r.vendor_id === vendor && r.eaten !== null && r.day < day && sunday(r.day) === sunday(day)).sort((a, b) => b.day.localeCompare(a.day)).slice(0, sunday(day) ? 3 : 6);
  if (had.length) return Math.ceil(had.reduce((a, r) => a + r.eaten!, 0) / had.length);
  return sleeping > 0 && meal !== 'night' ? sleeping : null;
}
export type MealDay = { day: string; ordered: number; eaten: number | null };
/** All meals of a day together; a day without any count has no "eaten". */
export function mealDays(rows: { day: string; ordered: number | null; eaten: number | null }[]): MealDay[] {
  const by = new Map<string, MealDay>();
  for (const r of rows) { const d = by.get(r.day) ?? { day: r.day, ordered: 0, eaten: null }; d.ordered += Number(r.ordered ?? 0); if (r.eaten !== null) d.eaten = (d.eaten ?? 0) + Number(r.eaten); by.set(r.day, d); }
  return [...by.values()].sort((a, b) => a.day.localeCompare(b.day));
}
export const leftOver = (days: MealDay[]) => { const d = days.filter((x) => x.eaten !== null), o = d.reduce((a, x) => a + x.ordered, 0), e = d.reduce((a, x) => a + x.eaten!, 0); return { ordered: o, eaten: e, left: Math.max(0, o - e), pct: o ? Math.round(((o - e) / o) * 100) : 0 }; };

export type BillLine = { meal: Meal; counted: number; billed: number | null; diff: number; amount: number };
/** The caterer's invoice against our own numbers, in what the contract pays for: eaten or ordered. */
export function billLines(months: MealMonth[], bill: Bill | undefined, prices: Price[], payBy: Camp['pay_by']): BillLine[] {
  return MEALS.flatMap((meal) => {
    const m = months.find((x) => x.meal === meal), counted = Number((payBy === 'ordered' ? m?.ordered : m?.eaten) ?? 0), billed = bill?.[meal] ?? null;
    if (!counted && !billed) return [];
    const diff = billed === null ? 0 : billed - counted;
    return [{ meal, counted, billed, diff, amount: diff * Number(prices.find((p) => p.item === meal)?.cost ?? 0) }];
  });
}

export type Route = { id: string; project_id: string; name: string; from_place: string; to_place: string; leaves_at: string; back_at: string | null; seats: number; plate: string | null; vendor_id: string | null; is_active: boolean };
export type RouteCost = { route_id: string; day_price: number; currency: string };
export type Ride = { route_id: string; day: string; riders: number };
export type RouteStat = Route & { days: number; avg: number; top: number; last: Ride | null; price: number | null; currency: string | null; perHead: number | null };
/** Passengers of the last days a route was counted. */
export function routeStats(routes: Route[], rides: Ride[], costs: RouteCost[]): RouteStat[] {
  return routes.map((r) => {
    const mine = rides.filter((x) => x.route_id === r.id).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 12), sum = mine.reduce((a, x) => a + x.riders, 0), avg = mine.length ? sum / mine.length : 0, c = costs.find((x) => x.route_id === r.id);
    return { ...r, days: mine.length, avg, top: Math.max(0, ...mine.map((x) => x.riders)), last: mine[0] ?? null, price: c ? Number(c.day_price) : null, currency: c?.currency ?? null, perHead: c && avg ? Number(c.day_price) / avg : null };
  });
}
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export type Join = { keep: RouteStat; drop: RouteStat; riders: number; saves: number | null };
/** Two routes of one project that go to the same place within half an hour of each other and whose busiest days fit into one bus. */
export function joinable(list: RouteStat[]): Join[] {
  const out: Join[] = [], used = new Set<string>(), live = list.filter((r) => r.is_active && r.days >= 5);
  for (const a of [...live].sort((x, y) => y.seats - x.seats || y.avg - x.avg)) for (const b of live) {
    if (a.id === b.id || used.has(a.id) || used.has(b.id) || a.project_id !== b.project_id || a.to_place !== b.to_place || Math.abs(minutes(a.leaves_at) - minutes(b.leaves_at)) > 30 || a.top + b.top > a.seats) continue;
    used.add(a.id); used.add(b.id); out.push({ keep: a, drop: b, riders: a.top + b.top, saves: b.price });
  }
  return out;
}

export const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
export const addMonths = (month: string, n: number) => { const d = new Date(`${month.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
export const lastDay = (month: string) => addDays(addMonths(month, 1), -1);
/** Nights of one stay inside a month, up to today. */
export function nights(s: { arrived_on: string | null; left_on: string | null }, month: string, today: string): number {
  if (!s.arrived_on) return 0;
  const end = [addMonths(month, 1), today, s.left_on ?? '9999-12-31'].sort()[0], start = s.arrived_on > month ? s.arrived_on : month;
  return Math.max(0, dayDiff(start, end));
}
