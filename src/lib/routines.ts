// Routine tasks: frequency → period key. In the old work tracking archive 95% of ~23k cards were "reopen the same job every day" cards;
// here no card is opened, only template + period record. A reason is mandatory when not done.

import { LC } from './tx-labels';

export const FREQ: [string, string][] = LC([['instant', 'Immediately'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['biweekly', 'Biweekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']]);
export const SLOT: [string, string][] = LC([['sabah', 'Morning'], ['gun', 'During the day'], ['aksam', 'Evening'], ['gece', 'Night shift']]);
export const AREA: [string, string][] = LC([['satinalma', 'Procurement'], ['ambar', 'Warehouse'], ['lojistik', 'Logistics'], ['kalite', 'Quality · HSE'], ['genel', 'SCM · general']]);
export const RUN_ST: Record<string, string> = LC({ done: 'Carried out', skipped: 'Not done', na: 'Not applicable' });
export const lab = (list: [string, string][], k?: string | null) => list.find(([x]) => x === k)?.[1] ?? k ?? '—';

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** ISO week number */
export function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { y: t.getUTCFullYear(), w: Math.ceil(((t.getTime() - y0.getTime()) / 864e5 + 1) / 7) };
}
/** Period key of the template on the given day. "Instant" routines count as daily (at least once a day). */
export function periodOf(freq: string, d: Date) {
  if (freq === 'daily' || freq === 'instant') return iso(d);
  if (freq === 'weekly') { const { y, w } = isoWeek(d); return `${y}-W${String(w).padStart(2, '0')}`; }
  if (freq === 'biweekly') { const { y, w } = isoWeek(d); return `${y}-B${String(Math.ceil(w / 2)).padStart(2, '0')}`; }
  if (freq === 'monthly') return iso(d).slice(0, 7);
  return String(d.getFullYear());
}
/** Periods in the last n days (denominator of the compliance rate) */
export function periodsIn(freq: string, days: number, end = new Date()) {
  const s = new Set<string>();
  for (let i = 0; i < days; i++) { const d = new Date(end.getTime() - i * 864e5); if ((freq === 'daily' || freq === 'instant') && d.getDay() === 0) continue; s.add(periodOf(freq, d)); }
  return Array.from(s);
}
export const today = () => iso(new Date());
export const LEVEL: [string, string][] = LC([['A', 'A · lowest'], ['B', 'B · low'], ['C', 'C · medium'], ['D', 'D · high'], ['E', 'E · highest']]);
export const VERIFY: Record<string, string> = LC({ ok: 'Checked', returned: 'Sent back' });
/** Not expected on a weekday switched off in the template (e.g. Sunday). weekdays: "123456" (Mon=1 … Sun=7) */
export const dueOn = (t: { freq: string; weekdays?: string | null }, d: Date) => {
  if (!['daily', 'instant'].includes(t.freq)) return true;
  const wd = String(((d.getDay() + 6) % 7) + 1);
  return t.weekdays ? t.weekdays.includes(wd) : d.getDay() !== 0;
};
export const checklistOf = (t: { checklist?: string | null }) => (t.checklist ?? '').split('\n').map((x) => x.replace(/^[-•·☐\s]+/, '').trim()).filter(Boolean);
