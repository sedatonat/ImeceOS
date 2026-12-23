// Site centre: all sites on one day. Pure functions, no I/O here.
import { actualProject, plannedProject } from './schedule';

type Sheet = { project_id: string; work_date: string; trade: string | null; headcount: number };
type Report = { id: string; project_id: string; report_date: string; weather: string | null; temp_min: number | null; temp_max: number | null; work_stopped_hours: number | null; status: string };
type Act = { id: string; project_id: string; weight: number; start_date: string | null; finish_date: string | null; bl_start: string | null; bl_finish: string | null; progress: number };
type Due = { project_id: string | null; due_date?: string | null };
type Permit = { project_id: string | null; valid_to: string | null };
export type SiteRow = {
  id: string; job: string; name: string; people: number;
  /** report of the day; null = not in yet (a draft does not count) */
  report: Report | null;
  /** unfinished activities whose finish date has passed */
  late: number; actual: number | null; planned: number | null;
  ncr: number; walk: number; walkLate: number; permits: number; permitsExpired: number;
};

/** Snow, storm, frost below −10° or heat above 40°: work outside needs a decision. */
export const badWeather = (r: Pick<Report, 'weather' | 'temp_min' | 'temp_max'> | null) =>
  !!r && (/kar|fırtına|sağanak|snow|storm|downpour|heavy/i.test(r.weather ?? '') || (r.temp_min !== null && Number(r.temp_min) <= -10) || (r.temp_max !== null && Number(r.temp_max) >= 40));

/** The day shown: today, or the last day with timesheets when nobody has entered today's yet. */
export const shownDay = (sheets: Pick<Sheet, 'work_date'>[], today: string) => sheets.reduce((m, s) => (s.work_date <= today && s.work_date > m ? s.work_date : m), '') || today;

/** A project is a working site when it has a timesheet or a daily report in the period that was loaded (last 7 days). */
export function siteRows(d: { projects: { id: string; job_no: string; name: string }[]; sheets: Sheet[]; reports: Report[]; acts: Act[]; ncr: Due[]; walks: Due[]; permits: Permit[] }, day: string, today: string, now: string): SiteRow[] {
  const of = <T extends { project_id: string | null }>(list: T[], id: string) => list.filter((x) => x.project_id === id);
  return d.projects.filter((p) => of(d.sheets, p.id).length || of(d.reports, p.id).length).map((p) => {
    const acts = of(d.acts, p.id), P = acts.map((a) => ({ id: a.id, weight: a.weight, start: a.start_date, finish: a.finish_date, bl_start: a.bl_start, bl_finish: a.bl_finish, progress: a.progress }));
    const walks = of(d.walks, p.id), permits = of(d.permits, p.id);
    return {
      id: p.id, job: p.job_no, name: p.name,
      people: of(d.sheets, p.id).filter((s) => s.work_date === day).reduce((a, s) => a + Number(s.headcount), 0),
      report: of(d.reports, p.id).find((r) => r.report_date === day && r.status !== 'draft') ?? null,
      late: acts.filter((a) => Number(a.progress) < 100 && !!a.finish_date && a.finish_date < today).length, actual: P.length ? actualProject(P) : null, planned: P.length ? plannedProject(P, today) : null,
      ncr: of(d.ncr, p.id).length, walk: walks.length, walkLate: walks.filter((w) => w.due_date && w.due_date < today).length,
      permits: permits.length, permitsExpired: permits.filter((x) => x.valid_to && x.valid_to < now).length,
    };
  });
}

/** Man-days per trade, most first. */
export function trades(sheets: Sheet[], project?: string): { trade: string; n: number }[] {
  const m = new Map<string, number>();
  for (const s of sheets) if (!project || s.project_id === project) m.set(s.trade ?? '', (m.get(s.trade ?? '') ?? 0) + Number(s.headcount));
  return [...m].map(([trade, n]) => ({ trade, n })).sort((a, b) => b.n - a.n);
}
