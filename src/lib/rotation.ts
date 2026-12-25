// Who goes home when, and is the permit still good on the way back (0168). Pure functions, no I/O here.
import { addDays, dayDiff } from './claims';
import { fmtDay } from './format';
import { L, tx } from './tx';

export type RotationState = 'late_back' | 'away' | 'planned' | 'over' | 'due' | 'on_site';
export type RotationSite = { project_id: string; people: number; away: number; late_back: number; over: number; due: number; planned: number; no_ticket: number; permit_bad: number; weeks: number[] };
export type RotationRule = { project_id: string; weeks_on: number; days_home: number; who: 'all' | 'permit'; ticket_days: number; permit_days: number };
export const WHO: Record<RotationRule['who'], string> = L({ all: 'Everybody on the site', permit: 'People from abroad, with a work permit' });
export type RotationPerson = {
  employee_id: string; name: string; reg_no: string; title: string | null; project_id: string; since: string; due_on: string; trip_id: string | null; out_on: string | null; back_on: string | null; ticket_out: string | null; ticket_back: string | null;
  cover_id: string | null; cover: string | null; leave_from: string | null; leave_to: string | null; leave_status: string | null; permit_id: string | null; permit_until: string | null; asked_on: string | null; expected_on: string | null;
  state: RotationState; no_ticket: boolean; permit_bad: boolean; permit_days: number; note: string | null; office: string | null; ref: string | null;
};
export const ROTATION_STATE: Record<RotationState, string> = L({ late_back: 'Is not back yet', away: 'At home', planned: 'Journey is planned', over: 'Should be at home', due: 'Goes home soon', on_site: 'Is working on site' });
export const ROTATION_TONE: Record<RotationState, 'danger' | 'info' | 'ok' | 'gold' | 'muted'> = { late_back: 'danger', away: 'info', planned: 'ok', over: 'danger', due: 'gold', on_site: 'muted' };
export const TABS = ['todo', 'away', 'next', 'permit', 'all'] as const;
export type RotationTab = (typeof TABS)[number];
export const TAB: Record<RotationTab, string> = L({ todo: 'To arrange', away: 'Away now', next: 'Next journeys', permit: 'Permits', all: 'Every person' });

/** What is left to do for one person, the most urgent first; empty when all is arranged. */
export function todo(p: Pick<RotationPerson, 'state' | 'no_ticket' | 'permit_bad' | 'asked_on' | 'expected_on' | 'back_on' | 'due_on' | 'out_on' | 'permit_until' | 'ticket_out' | 'ticket_back'>, today: string): string[] {
  const out: string[] = [];
  if (p.state === 'late_back') out.push(tx('should have been back {n} days ago', { n: dayDiff(p.back_on!, today) }));
  if (p.state === 'over') out.push(tx('due to go home for {n} days', { n: dayDiff(p.due_on, today) }));
  if (p.no_ticket) out.push(!p.ticket_out && !p.ticket_back ? tx('no ticket yet, leaves on {d}', { d: fmtDay(p.out_on) }) : p.ticket_out ? tx('the way back has no ticket') : tx('the way out has no ticket'));
  if (p.permit_bad && !p.asked_on) out.push(p.permit_until && p.permit_until < today ? tx('the permit ran out on {d}', { d: fmtDay(p.permit_until) }) : tx('the permit ends on {d}', { d: fmtDay(p.permit_until) }));
  else if (p.permit_bad && p.expected_on && p.expected_on < today) out.push(tx('the new permit was expected on {d}', { d: fmtDay(p.expected_on) }));
  return out;
}
/** The days a new journey starts with: an approved leave, else the day the rotation ends (or tomorrow when that is over) and the days at home of the site. */
export function firstDays(p: Pick<RotationPerson, 'due_on' | 'leave_from' | 'leave_to' | 'leave_status'>, rule: Pick<RotationRule, 'days_home'> | undefined, today: string): { out: string; back: string; leave: boolean } {
  if (p.leave_from && p.leave_to && p.leave_status === 'approved' && p.leave_from > today) return { out: p.leave_from, back: addDays(p.leave_to, 1), leave: true };
  const out = p.due_on > today ? p.due_on : addDays(today, 3);
  return { out, back: addDays(out, rule?.days_home ?? 14), leave: false };
}
/** Does the permit still last long enough on the day of the return? */
export const lasts = (until: string | null, back: string, days: number) => until === null || until >= addDays(back, days);
/** The Mondays-to-come of the twelve bars: the first day of each week from today. */
export const weekDays = (today: string, n = 12) => Array.from({ length: n }, (_, i) => addDays(today, i * 7));
export const sumSites = (list: RotationSite[]) => list.reduce((a, s) => ({ people: a.people + s.people, away: a.away + s.away, late_back: a.late_back + s.late_back, over: a.over + s.over, due: a.due + s.due, planned: a.planned + s.planned, no_ticket: a.no_ticket + s.no_ticket, permit_bad: a.permit_bad + s.permit_bad }), { people: 0, away: 0, late_back: 0, over: 0, due: 0, planned: 0, no_ticket: 0, permit_bad: 0 });
