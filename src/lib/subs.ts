// Subscriptions (0169): what is paid every year, for how many people, who does not use it, and the last day to cancel.
import { addDays, dayDiff } from './claims';
import { readDay } from './forward-date';
import { L } from './tx';

export type Step = 'keep' | 'fewer' | 'end';
export type Sub = {
  id: string; name: string; supplier: string | null; vendor_id: string | null; use_for: string | null; per: 'seat' | 'whole'; seats: number | null; price: number; every: 'month' | 'year'; currency: string; owner_id: string | null; renews_on: string; months: number; notice_days: number; self_renews: boolean;
  next_step: Step | null; next_seats: number | null; next_why: string | null; decided_on: string | null; decided_by: string | null; used_on: string | null; ended_on: string | null; note: string | null;
};
export type SubCount = { sub_id: string; people: number; gone: number; idle: number };
export type Seat = { seat_id: string; employee_id: string; name: string; reg_no: string; title: string | null; project_id: string | null; since: string; last_used: string | null; gone_on: string | null; idle: boolean };
export type Turn = { id: string; on_day: string; what: Step | 'self' | 'ran_out'; seats: number | null; yearly: number | null; why: string | null; by_user: string | null };
export const STEP: Record<Step, string> = L({ keep: 'Goes on', fewer: 'Goes on with fewer seats', end: 'Will be cancelled' });
export const TURN: Record<Turn['what'], string> = L({ keep: 'Renewed as it was', fewer: 'Renewed with fewer seats', end: 'Cancelled', self: 'Renewed itself, nobody decided', ran_out: 'Ran out, nobody decided' });

export const perSeat = (s: Pick<Sub, 'price' | 'every'>) => s.price * (s.every === 'month' ? 12 : 1);
export const yearly = (s: Pick<Sub, 'price' | 'every' | 'per' | 'seats'>, seats = s.seats) => perSeat(s) * (s.per === 'seat' ? seats ?? 0 : 1);
/** The last day on which it can still be cancelled or made smaller. */
export const lastDay = (s: Pick<Sub, 'renews_on' | 'notice_days'>) => addDays(s.renews_on, -s.notice_days);

export type SubState = 'missed' | 'decide' | 'ends' | 'set' | 'calm';
/** decide = the last day to cancel is near · missed = it has passed and it renews itself · ends = it runs out unless somebody buys it again · set = decided. */
export function subState(s: Sub, today: string): SubState {
  if (s.next_step) return 'set';
  if (!s.self_renews) return dayDiff(today, s.renews_on) <= Math.max(45, s.notice_days) ? 'ends' : 'calm';
  const left = dayDiff(today, lastDay(s));
  return left < 0 ? 'missed' : left <= 45 ? 'decide' : 'calm';
}

export type Waste = { free: number; gone: number; idle: number; seats: number; money: number };
/** Seats nobody needs: never given, held by somebody who left, or not used for two months. */
export function waste(s: Sub, c: SubCount | undefined): Waste {
  if (s.per !== 'seat') return { free: 0, gone: 0, idle: 0, seats: 0, money: 0 };
  const free = Math.max(0, (s.seats ?? 0) - (c?.people ?? 0)), gone = c?.gone ?? 0, idle = c?.idle ?? 0, seats = free + gone + idle;
  return { free, gone, idle, seats, money: seats * perSeat(s) };
}
/** How many seats are enough: who really works with it, and never less than one. */
export const enough = (s: Sub, c: SubCount | undefined) => Math.max(1, (s.seats ?? 0) - waste(s, c).seats);

export type SignIn = { who: string; on: string | null };
/** A pasted list: "ali@firma.com  12.12.2026", one person per line, columns set apart by tab, semicolon or comma. Lines without a person (a heading) are told apart by the day that cannot be read. */
export function readSignIns(text: string): { rows: SignIn[]; unread: string[] } {
  const rows: SignIn[] = [], unread: string[] = [];
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const cells = line.split(/\t|;|,/).map((c) => c.trim().replace(/^"|"$/g, '')).filter(Boolean), found = cells.map((c) => readDay(c.split(/[ T]/)[0])), at = found.findIndex((d) => d), tail = at < 0 ? /^(.*\S)\s+(\d{4}-\d\d-\d\d|\d{1,2}[./]\d{1,2}[./]\d{4})(\s+\d{1,2}:\d\d.*)?$/.exec(line) : null, on = at >= 0 ? found[at] : tail ? readDay(tail[2]) : null;
    const names = tail && on ? [tail[1]] : cells.filter((_, j) => j !== at), who = names.find((c) => c.includes('@')) ?? names[0];
    const never = !on && cells.length > 1 && /^(never|hiç|hic|yok|none|-|–|—)$/i.test(cells[cells.length - 1]);
    if (who && (on || never)) rows.push({ who, on }); else if (i > 0) unread.push(line.slice(0, 80));
  }
  return { rows, unread };
}
