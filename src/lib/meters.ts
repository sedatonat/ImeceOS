// Power, water, gas and fuel of a site (0169): what each meter used in a month, who pays it, and what nobody accounts for.
import { addMonths, lastDay } from './camp';
import { parseNumber, twoMeanings } from './number';
import { L } from './tx';

export const METER_KINDS = ['power', 'water', 'gas', 'fuel'] as const;
export type MeterKind = (typeof METER_KINDS)[number];
export const METER_KIND: Record<MeterKind, string> = L({ power: 'Electricity', water: 'Water', gas: 'Natural gas', fuel: 'Heating fuel' });
export const METER_UNIT: Record<MeterKind, string> = { power: 'kWh', water: 'm³', gas: 'm³', fuel: 'L' };
export type Meter = { id: string; project_id: string; camp_id: string | null; kind: MeterKind; code: string; place: string; main_id: string | null; vendor_id: string | null; pays: boolean; factor: number; price: number | null; currency: string; supplier: string | null; start_on: string; start_value: number; ended_on: string | null; note: string | null };
export type MeterMonth = { meter_id: string; used: number | null; until_on: string | null; guess: boolean; usual: number | null; unit_price: number | null; price_from: 'agreed' | 'bill' | 'last' | null; amount: number | null; last_on: string; last_value: number; bill_id: string | null; billed: number | null; counted: number | null };
export type Reading = { id: string; meter_id: string; on_day: string; value: number; new_from: number | null; guess: boolean; note: string | null; created_by: string | null };
export type MeterBill = { id: string; meter_id: string; from_on: string; to_on: string; qty: number; amount: number; number: string | null };
export type FirmLine = { meter: string; code: string; place: string; kind: MeterKind; used: number | null; price: number | null; amount: number | null; until: string | null };
export type FirmUse = { project_id: string; vendor_id: string; currency: string; amount: number; lines: FirmLine[]; ready: boolean; charge_id: string | null; charged: number | null; claim_id: string | null; claim_status: string | null };

const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
export const running = (m: Meter, day: string) => m.start_on < day && (!m.ended_on || m.ended_on >= day);
/** A meter has to be read when its last number does not reach the first day of this month. */
export const toRead = (m: Meter, u: Pick<MeterMonth, 'last_on'> | undefined, today: string) => !m.ended_on && m.start_on < `${today.slice(0, 7)}-01` && (u?.last_on ?? m.start_on) < `${today.slice(0, 7)}-01`;

/** This month against the three months before it, at the same number of days: 0.4 = 40 % more. Null while too little is known. */
export function swing(u: MeterMonth | undefined, month: string): number | null {
  if (!u || u.used === null || !u.usual || !u.until_on) return null;
  const all = days(month, addMonths(month, 1)), seen = Math.min(all, days(month, u.until_on));
  return seen < 7 ? null : (u.used / seen) * all / u.usual - 1;
}
/** A number read from a meter. "27,016" may mean two numbers; the one before it tells which, because a meter never runs backwards. NaN when it cannot be known. */
export function readingOf(raw: string | null | undefined, last: number | null): number | null {
  const two = last ? twoMeanings(raw) : null;
  if (two && two[1] < last!) return two[0];
  return two && two[1] < last! * 3 ? two[1] : parseNumber(raw);
}
/** Far more than usual, or far less (a leak, a broken meter, a wrong number). */
export const unusual = (s: number | null) => s !== null && (s > 0.4 || s < -0.6);

export type Net = { main: Meter; use: MeterMonth | undefined; subs: { m: Meter; u: MeterMonth | undefined }[]; split: number; lost: number | null; lostPct: number | null; over: boolean };
/** Every meter of a supplier with the meters behind it; what the meters behind it do not explain is lost. */
export function nets(meters: Meter[], uses: MeterMonth[], month: string): Net[] {
  const of = new Map(uses.map((u) => [u.meter_id, u])), end = lastDay(month), here = meters.filter((m) => m.start_on <= end && (!m.ended_on || m.ended_on > month));
  return here.filter((m) => !m.main_id).sort((a, b) => METER_KINDS.indexOf(a.kind) - METER_KINDS.indexOf(b.kind) || a.code.localeCompare(b.code)).map((main) => {
    const use = of.get(main.id), subs = here.filter((x) => x.main_id === main.id).map((m) => ({ m, u: of.get(m.id) })).sort((a, b) => (b.u?.used ?? 0) - (a.u?.used ?? 0) || a.m.code.localeCompare(b.m.code));
    const split = subs.reduce((a, x) => a + (x.u?.used ?? 0), 0), all = subs.length > 0 && use?.used != null && use.used > 0 && subs.every((x) => x.u?.until_on === use.until_on), gap = all ? use!.used! - split : null;
    return { main, use, subs, split, lost: gap === null ? null : Math.max(0, gap), lostPct: gap === null ? null : Math.max(0, gap) / use!.used! * 100, over: gap !== null && gap < -0.02 * use!.used! };
  });
}

export type Shares = { cost: number; firms: number; own: number; lost: number };
/** The money of a supplier's meter: what firms pay, what is ours, and what nobody accounts for. */
export function shares(n: Net): Shares {
  const price = n.use?.unit_price ?? 0, cost = n.use?.amount ?? 0;
  if (!n.subs.length) return { cost, firms: n.main.vendor_id && n.main.pays ? cost : 0, own: n.main.vendor_id && n.main.pays ? 0 : cost, lost: 0 };
  const firms = n.subs.filter((x) => x.m.vendor_id && x.m.pays).reduce((a, x) => a + (x.u?.amount ?? 0), 0), lost = (n.lost ?? 0) * price;
  return { cost, firms, lost, own: Math.max(0, cost - firms - lost) };
}

/** The running total of a meter from its readings; a changed meter goes on where the old one stopped. */
export function curve(m: Meter, readings: Reading[]): { on: string; total: number }[] {
  let at = Number(m.start_value), total = 0;
  const out = [{ on: m.start_on, total: 0 }];
  for (const r of readings.filter((x) => x.meter_id === m.id).sort((a, b) => a.on_day.localeCompare(b.on_day))) { total += (Number(r.value) - at) * Number(m.factor); at = Number(r.new_from ?? r.value); out.push({ on: r.on_day, total }); }
  return out;
}
/** Units between two days by our own numbers; days between two readings count evenly. Outside of what was read the counter stands still. */
export function unitsBetween(c: { on: string; total: number }[], from: string, to: string): number {
  const at = (day: string) => { const i = c.findIndex((p) => p.on >= day); if (i < 0) return c[c.length - 1].total; if (i === 0) return c[0].total; const a = c[i - 1], b = c[i]; return a.total + (b.total - a.total) * days(a.on, day) / days(a.on, b.on); };
  return at(to) - at(from);
}
/** What was used in a month. Null when nothing is known of the month. */
export const monthUse = (c: { on: string; total: number }[], month: string): number | null => {
  const to = addMonths(month, 1);
  return c.length < 2 || c[c.length - 1].on <= month || c[0].on >= to ? null : unitsBetween(c, month, to);
};
/** How much more (0.05 = 5 %) the supplier counted than we did for the same days. Null while our numbers do not cover the bill; three percent either way are two people reading on two mornings. */
export const billGap = (billed: number | null | undefined, counted: number | null | undefined): number | null => (!billed || !counted || counted <= 0 ? null : billed / counted - 1);
export const billWrong = (gap: number | null) => gap !== null && Math.abs(gap) > 0.03;
