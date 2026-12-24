// Boards (0151): what waits for a decision, what was decided, whether it is signed and carried out.
import { addDays, dayDiff } from './claims';
import { fmtDay } from './format';
import { tx, L } from './tx';

export type Duty = 'chair' | 'member' | 'secretary';
export type Member = { board_id: string; person_id: string; duty: Duty; sort: number };
export type Board = { id: string; name: string; kind: 'board' | 'safety' | 'committee'; short: string; unit_id: string | null; project_id: string | null; every_days: number | null; is_active: boolean; note: string | null; members: Member[] };
export type Meeting = { id: string; board_id: string; on_day: string; place: string | null; held: boolean; present: string[]; minutes: string | null };
export type DecisionStatus = 'waiting' | 'decided' | 'done' | 'rejected' | 'withdrawn';
export type Decision = {
  id: string; board_id: string; project_id: string | null; title: string; reason: string | null; needed_on: string | null; amount: number | null; currency: string | null; link: string | null; asked_by: string | null; asked_on: string; moved: number;
  status: DecisionStatus; number: string | null; way: 'meeting' | 'circulation' | null; meeting_id: string | null; decided_on: string | null; body: string | null; owner_id: string | null; due_on: string | null; done_on: string | null; done_note: string | null;
  registry: 'none' | 'needed' | 'done'; registry_on: string | null;
};
export type Sign = { decision_id: string; person_id: string; vote: 'for' | 'against'; signed_on: string | null };

export const BOARD_KIND = L({ board: 'Board of directors', committee: 'Committee', safety: 'OHS committee' }) as Record<Board['kind'], string>;
export const DUTY = L({ chair: 'Chair', member: 'Member', secretary: 'Secretary' }) as Record<Duty, string>;
export const DECISION_STATUS = L({ waiting: 'Waits for the board', decided: 'To be carried out', done: 'Carried out', rejected: 'Not approved', withdrawn: 'Withdrawn' }) as Record<DecisionStatus, string>;
export const decisionHref = (id: string) => `/app/reports/decisions?id=${id}`;

/** The secretary keeps the book, the others decide. */
export const voters = (b: Board) => b.members.filter((m) => m.duty !== 'secretary');
/** More than half of all members: a board can meet with them, and a decision by circulation needs their written approval (Turkish Commercial Code, art. 390). */
export const majority = (n: number) => Math.floor(n / 2) + 1;

/** When a board met, when it meets again, and by when its own rhythm asks for the next meeting. `open` = the planned day has passed and nobody wrote what became of it. */
export function rhythm(b: Board, meetings: Meeting[], today: string) {
  const mine = meetings.filter((m) => m.board_id === b.id).sort((x, y) => x.on_day.localeCompare(y.on_day));
  const last = mine.filter((m) => m.held).at(-1) ?? null, next = mine.find((m) => !m.held && m.on_day >= today) ?? null, open = mine.filter((m) => !m.held && m.on_day < today).at(-1) ?? null;
  const due = last && b.every_days ? addDays(last.on_day, b.every_days) : null;
  return { last, next, open, due, late: !next && due && due < today ? dayDiff(due, today) : 0 };
}

/** A topic whose day comes before the board meets: `passed` = the day is gone, `before` = the board meets too late or has no date. */
export function tooLate(d: Decision, next: Meeting | null, today: string): 'passed' | 'before' | null {
  if (d.status !== 'waiting' || !d.needed_on) return null;
  if (d.needed_on < today) return 'passed';
  return next ? (next.on_day > d.needed_on ? 'before' : null) : dayDiff(today, d.needed_on) <= 21 ? 'before' : null;
}
export const isLate = (d: Decision, today: string) => d.status === 'decided' && !!d.due_on && d.due_on < today;

/** The signatures of one decision. By circulation it counts only when more than half of all members have approved in writing. */
export function signState(d: Decision, signs: Sign[], b: Board | undefined, today: string) {
  const mine = signs.filter((s) => s.decision_id === d.id), missing = mine.filter((s) => !s.signed_on), have = mine.length - missing.length;
  const need = d.way === 'circulation' && b ? majority(voters(b).length) : 0, yes = mine.filter((s) => s.signed_on && s.vote === 'for').length;
  return { all: mine, missing, have, need, counts: yes >= need, old: missing.length > 0 && !!d.decided_on && dayDiff(d.decided_on, today) > 14 };
}

/** The text of the invitation, to paste into a message or an e-mail. */
export function invitation(b: Board, m: Meeting, topics: Decision[], more: string[] = []): string {
  return [tx('{b} meets on {d}.', { b: b.name, d: fmtDay(m.on_day) }), m.place ? tx('Place: {p}', { p: m.place }) : '', topics.length + more.length ? `\n${tx('Agenda')}:` : '', ...[...more, ...topics.map((t) => t.title)].map((t, i) => `${i + 1}. ${t}`)].filter(Boolean).join('\n');
}

/** The nearest day first; what has no day stands at the end. */
export const byDay = (a: Decision, b: Decision) => (a.needed_on ?? a.due_on ?? '9999').localeCompare(b.needed_on ?? b.due_on ?? '9999') || a.asked_on.localeCompare(b.asked_on);
