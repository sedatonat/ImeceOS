// What we would owe our people if they left (0168), by Turkish labour law. Pure functions, no I/O here.
export type BurdenSite = { project_id: string | null; people: number; severance: number; coming: number; notice: number; leave_days: number; leave_pay: number; capped: number; soon: number; end_on: string | null; at_end: number | null; booked: number; no_pay: number };
export type BurdenPerson = { employee_id: string; name: string; reg_no: string; title: string | null; start_date: string; days: number; gross: number; capped: boolean; severance: number; coming: number; notice_weeks: number; notice: number; leave_days: number; leave_pay: number };

const add = (a: number, b: number | null) => Math.round((a + Number(b ?? 0)) * 100) / 100;
export function sumBurden(list: BurdenSite[]): BurdenSite {
  return list.reduce((a, s) => ({ ...a, people: a.people + s.people, severance: add(a.severance, s.severance), coming: add(a.coming, s.coming), notice: add(a.notice, s.notice), leave_days: add(a.leave_days, s.leave_days), leave_pay: add(a.leave_pay, s.leave_pay), capped: a.capped + s.capped, soon: a.soon + s.soon, at_end: add(a.at_end ?? 0, s.at_end), booked: add(a.booked, s.booked), no_pay: a.no_pay + s.no_pay }),
    { project_id: null, people: 0, severance: 0, coming: 0, notice: 0, leave_days: 0, leave_pay: 0, capped: 0, soon: 0, end_on: null, at_end: 0, booked: 0, no_pay: 0 });
}
/** Severance that is not in the books yet; negative when the books hold too much. */
export const missing = (s: Pick<BurdenSite, 'severance' | 'booked'>) => add(s.severance, -s.booked);
/** The books and the calculation agree within one percent. */
export const booksFit = (s: Pick<BurdenSite, 'severance' | 'booked'>) => Math.abs(missing(s)) <= Math.max(1, s.severance * 0.01);
/** Everything a person would be paid on leaving today. */
export const owed = (p: Pick<BurdenSite, 'severance' | 'notice' | 'leave_pay'>) => add(add(p.severance, p.notice), p.leave_pay);
/** Full years and months between the first day and today: 4 years 7 months. */
export const service = (days: number) => ({ years: Math.floor(days / 365), months: Math.floor((days % 365) / 30.4375) });
