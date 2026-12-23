// 6-week look-ahead: constraints per activity and weekly promises (server + client, no I/O here). Rules live in the database (0122).
import { addDays, dayNo } from './schedule';
import { L } from './tx';

export const KINDS = ['material', 'drawing', 'permit', 'equipment', 'crew', 'previous'] as const;
export type Kind = (typeof KINDS)[number];
export type State = 'clear' | 'open' | 'blocked' | 'unchecked';
export const KIND: Record<Kind, string> = L({ material: 'Material', drawing: 'Drawing', permit: 'Permit', equipment: 'Machine', crew: 'Crew', previous: 'Previous work' });
export const OWNER: Record<Kind, string> = L({ material: 'Procurement', drawing: 'Design', permit: 'HSE', equipment: 'Plant and equipment', crew: 'Site', previous: 'Planning' });
export const STATE: Record<State, string> = L({ clear: 'No obstacle', open: 'Held up', blocked: 'Stops the work', unchecked: 'Not checked' });
export const REASONS = [...KINDS, 'weather', 'other'] as const;
export const REASON: Record<(typeof REASONS)[number], string> = L({ material: 'Material', drawing: 'Drawing', permit: 'Permit', equipment: 'Machine', crew: 'Crew', previous: 'Previous work', weather: 'Weather', other: 'Other' });

export type Constraint = { s: State; auto?: boolean; n?: number; note?: string; at?: string; by?: string };
export type Activity = { id: string; code: string; name: string; start: string; finish: string; progress: number; responsible: string | null; wps: string | null; c: Record<Kind, Constraint> };
export type Pledge = { id: string; activity: string; code: string; name: string; week: string; target: number; reached: number | null; reason: string | null };

export const WEEKS = 6;
/** Monday of the week a day belongs to (1970-01-01 was a Thursday). */
export const monday = (day: string) => addDays(day, -((dayNo(day) + 3) % 7));
export const weeksFrom = (today: string) => Array.from({ length: WEEKS }, (_, i) => addDays(monday(today), i * 7));

/** The worst of the six states decides; "not checked" is never good enough. */
export function readiness(a: Pick<Activity, 'c'>): State {
  const s = KINDS.map((k) => a.c[k].s);
  return (['blocked', 'open', 'unchecked'] as const).find((x) => s.includes(x)) ?? 'clear';
}

/** Position of the bar inside the six weeks, in percent; null when the activity is outside. A late activity ends at today. */
export function bar(a: Pick<Activity, 'start' | 'finish'>, today: string): { left: number; width: number; late: boolean } | null {
  const from = dayNo(monday(today)), span = WEEKS * 7, late = dayNo(a.finish) < dayNo(today);
  const s = Math.max(0, dayNo(a.start) - from), e = Math.min(span, dayNo(late ? today : a.finish) - from + 1);
  return e <= s ? null : { left: (s / span) * 100, width: ((e - s) / span) * 100, late };
}

/** Progress to promise for a week: an even share of what is left until the finish date. */
export function suggestTarget(a: Pick<Activity, 'progress' | 'finish'>, week: string, today: string): number {
  const left = Math.max(1, dayNo(a.finish) - dayNo(today) + 1), until = Math.max(1, dayNo(week) + 6 - dayNo(today) + 1);
  return Math.min(100, Math.max(Math.floor(a.progress) + 1, Math.round(a.progress + (100 - a.progress) * Math.min(1, until / left))));
}

export const kept = (p: Pick<Pledge, 'reached' | 'target'>) => (p.reached ?? 0) >= p.target;
/** Kept promises of a finished week in percent; null when nothing was promised. */
export function keptShare(list: Pledge[], week: string): number | null {
  const w = list.filter((p) => p.week === week);
  return w.length ? (w.filter(kept).length / w.length) * 100 : null;
}

export function summary(acts: Activity[]) {
  const all = acts.flatMap((a) => KINDS.map((k) => ({ k, s: a.c[k].s }))), n = (s: State) => all.filter((x) => x.s === s).length;
  const by = KINDS.map((k) => ({ k, n: all.filter((x) => x.k === k && (x.s === 'open' || x.s === 'blocked')).length })).sort((a, b) => b.n - a.n)[0];
  return { ready: acts.filter((a) => readiness(a) === 'clear').length, open: n('open') + n('blocked'), blocked: n('blocked'), unchecked: n('unchecked'), top: by?.n ? by : null };
}
