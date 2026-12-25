// The same day counted four ways (0168): timesheet, gate book, lunches and the firm's own list. Pure functions, no I/O here.
import type { Tone } from '@/components/ui';
import { L, tx } from './tx';
import { fmtDay, fmtNum } from './format';

export type ManMonth = { project_id: string; vendor_id: string | null; month: string; sheet: number; days: number; gate: number | null; gate_days: number; sheet_gate: number | null; lunch: number | null; sheet_lunch: number | null; claim: number | null; agreed: number | null };
export type ManDay = { vendor_id: string | null; day: string; sheet: number | null; gate: number | null; lunch: number | null };
export type ManState = 'more' | 'gate' | 'eaten' | 'less' | 'open' | 'fits' | 'agreed';
export const STATE: Record<ManState, string> = L({ more: 'Asks for more', gate: 'Gate and timesheet differ', eaten: 'More lunches than people', less: 'Asks for less', open: 'No list yet', fits: 'All agree', agreed: 'Settled' });
export const STATE_TONE: Record<ManState, Tone> = { more: 'danger', gate: 'warn', eaten: 'warn', less: 'info', open: 'muted', fits: 'ok', agreed: 'ok' };
export const STATE_ORDER: ManState[] = ['more', 'gate', 'eaten', 'less', 'open', 'fits', 'agreed'];

/** 0.05 = five percent above the timesheet of the same days. */
export const above = (n: number | null, sheet: number | null) => (n === null || !sheet ? null : n / sheet - 1);
/** One person more or less a day is a counting error, not a difference. */
export function manState(m: ManMonth): ManState {
  if (m.agreed !== null) return 'agreed';
  const near = Math.max(1, m.sheet * 0.01), gate = above(m.gate, m.sheet_gate), lunch = above(m.lunch, m.sheet_lunch);
  if (m.claim !== null && m.claim > m.sheet + near) return 'more';
  if (m.claim !== null && m.claim < m.sheet - near) return 'less';
  if (gate !== null && Math.abs(gate) > 0.05) return 'gate';
  if (lunch !== null && lunch > 0.15) return 'eaten';
  return m.claim === null ? 'open' : 'fits';
}
/** Days on which the gate counted clearly other than the timesheet, the biggest difference first. */
export const oddDays = (days: ManDay[]) => days.flatMap((d) => (d.sheet !== null && d.gate !== null && Math.abs(d.gate - d.sheet) > Math.max(1, d.sheet * 0.05) ? [{ ...d, diff: d.gate - d.sheet }] : []))
  .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || a.day.localeCompare(b.day));

/** Text for the firm: what we counted, and the days whose names we ask for. */
export function askNames(o: { firm: string; site: string; month: string; m: ManMonth; odd: ReturnType<typeof oddDays> }): string {
  const { m } = o, out = [tx('To {firm}', { firm: o.firm }), '', tx('Subject: man-days of {month}, {site}', { month: o.month, site: o.site }), '',
    m.claim === null ? tx('Our timesheets show {n} man-days for your people in this month.', { n: fmtNum(m.sheet, 0) }) : tx('Your list shows {a} man-days for this month, our timesheets show {b}.', { a: fmtNum(m.claim, 1), b: fmtNum(m.sheet, 0) })];
  if (m.gate !== null && m.sheet_gate !== null) out.push(tx('On the {d} days with a gate count, {a} people came in; the timesheets of the same days hold {b}.', { d: m.gate_days, a: fmtNum(m.gate, 0), b: fmtNum(m.sheet_gate, 0) }));
  if (o.odd.length) out.push('', tx('The counts are furthest apart on these days:'), ...o.odd.slice(0, 8).map((d) => `- ${fmtDay(d.day)}: ${tx('timesheet {a}, gate {b}', { a: d.sheet!, b: d.gate! })}`));
  out.push('', m.claim === null ? tx('Please send us your own list, with the names of each day.') : tx('Please send us the names of each day, so that we can settle the month together.'));
  return out.join('\n');
}
