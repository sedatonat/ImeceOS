import { L } from './tx';

/**
 * Public holidays and working days (Block 7). The real calculation is in the database (`hr_working_days`, the
 * `hr_leave_days` trigger); this file applies the same rule for the form preview and on-screen texts.
 * Rule: Sunday never counts; Saturday follows the organisation setting; a full holiday does not count; a half day (eve) counts 0.5.
 */
export type Holiday = { day: string; name: string; half_day: boolean; needs_check?: boolean };

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Working days, start and end included. Dates are yyyy-mm-dd. 0 for an invalid range. */
export function workingDays(start: string, end: string, holidays: Holiday[], saturdayWorkday = true): number {
  if (!start || !end || end < start) return 0;
  const off = new Map(holidays.map((h) => [h.day, h.half_day]));
  let n = 0;
  for (let d = new Date(`${start}T00:00:00Z`), last = new Date(`${end}T00:00:00Z`), i = 0; d <= last && i < 400; d.setUTCDate(d.getUTCDate() + 1), i++) {
    const wd = d.getUTCDay();
    if (wd === 0 || (wd === 6 && !saturdayWorkday)) continue;
    const h = off.get(iso(d));
    n += h === undefined ? 1 : h ? 0.5 : 0;
  }
  return n;
}

export const WEEKDAY = L(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
export const weekday = (day: string) => WEEKDAY[new Date(`${day}T00:00:00Z`).getUTCDay()];
