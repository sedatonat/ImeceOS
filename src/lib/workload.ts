/** Who carries how much work (tm_workload, 0150): hours of open cards against the days somebody is at work. Pure. */
import { addDays, dayDiff } from './claims';

export type Card = { id: string; key: string; title: string; space: string; project_id: string | null; type: string; prio: string; status: string; who: string | null; start: string | null; due: string | null; mins: number | null; moved: string };
export type Rule = { id: string; title: string; space: string; space_name: string; freq: string; weekdays: string; at: string; who: string | null; active: boolean; replace: boolean; mine: boolean; open: number; free: number; first: string | null; last: string | null };
export type Away = { user_id: string; from_on: string; to_on: string };
export type Load = { cards: Card[]; loose: Card[]; rules: Rule[] };
export const DAY_HOURS = 8, WEEKS = 4;

const wd = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
export const monday = (d: string) => addDays(d, -((wd(d) + 6) % 7));
export const weeksFrom = (today: string, n = WEEKS) => Array.from({ length: n }, (_, i) => addDays(monday(today), i * 7));
/** Working days of a stretch: no weekend, no holiday. */
export function workdays(from: string, to: string, off: Set<string>): string[] {
  const out: string[] = [];
  for (let d = from, i = 0; d <= to && i < 400; d = addDays(d, 1), i++) if (wd(d) % 6 && !off.has(d)) out.push(d);
  return out;
}
export type Week = { from: string; hours: number; room: number; away: number; cards: Card[] };
export type Person = { id: string; cards: Card[]; weeks: Week[]; late: Card[]; undated: number; unknown: number; later: number };

/** The hours of a card are spread evenly over the working days left until its date; what is late or due today counts at once. */
export function spread(c: Card, today: string, weeks: string[], off: Set<string>): number[] {
  const out = weeks.map(() => 0), h = (c.mins ?? 0) / 60;
  if (!h || !c.due) return out;
  const from = c.start && c.start > today ? c.start : today, days = c.due > from ? workdays(from, c.due, off) : [];
  if (!days.length) { const i = weeks.findIndex((w) => c.due! < addDays(w, 7)); if (i >= 0) out[i] += h; return out; }
  for (const d of days) { const i = weeks.findIndex((w) => d >= w && d < addDays(w, 7)); if (i >= 0) out[i] += h / days.length; }
  return out;
}
/** `also` = people to list although they hold no card. */
export function people(cards: Card[], away: Away[], off: Set<string>, today: string, also: string[] = [], n = WEEKS): Person[] {
  const weeks = weeksFrom(today, n), end = addDays(weeks[n - 1], 6), by = new Map<string, Card[]>(also.map((id) => [id, []]));
  for (const c of cards) if (c.who) by.set(c.who, [...(by.get(c.who) ?? []), c]);
  return [...by].map(([id, list]) => {
    const parts = list.map((c) => ({ c, h: spread(c, today, weeks, off) })), gone = away.filter((a) => a.user_id === id);
    return {
      id, cards: list, late: list.filter((c) => c.due && c.due < today), undated: list.filter((c) => !c.due).length, unknown: list.filter((c) => !c.mins).length, later: list.filter((c) => c.due && c.due > end).length,
      weeks: weeks.map((from, i) => {
        const days = workdays(i ? from : today, addDays(from, 6), off), out = days.filter((d) => gone.some((a) => d >= a.from_on && d <= a.to_on)).length;
        return { from, hours: parts.reduce((a, p) => a + p.h[i], 0), room: (days.length - out) * DAY_HOURS, away: out, cards: parts.filter((p) => p.h[i] > 0).map((p) => p.c) };
      }),
    };
  }).sort((a, b) => fullness(b) - fullness(a) || b.cards.length - a.cards.length);
}
/** Work against time over the weeks shown; 1 = exactly full. */
export const fullness = (p: Person) => { const h = p.weeks.reduce((a, w) => a + w.hours, 0), r = p.weeks.reduce((a, w) => a + w.room, 0); return r ? h / r : h ? 9 : 0; };
/** Hours still free over the weeks shown. */
export const spareHours = (p: Person) => Math.max(0, p.weeks.reduce((a, w) => a + w.room - w.hours, 0));
export const level = (w: Pick<Week, 'hours' | 'room'>) => (w.hours > w.room * 1.1 + 0.01 ? 'over' : w.hours > w.room * 0.8 ? 'full' : 'free');
/** A card nobody has moved for a month after its date: still needed? */
export const forgotten = (c: Card, today: string) => !!c.due && dayDiff(c.due, today) > 30 && dayDiff(c.moved, today) > 30;
