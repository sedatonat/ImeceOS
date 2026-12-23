// Project 360: one project on one page, and all projects side by side. Pure functions, no I/O here.
import { actualProject, plannedProject } from './schedule';

export type Act = { id: string; weight: number; start_date: string | null; finish_date: string | null; bl_start: string | null; bl_finish: string | null; progress: number };
export type Progress = { actual: number; planned: number; /** actual minus planned, in points; below 0 = behind */ diff: number; finish: string | null; /** unfinished activities whose finish date has passed */ late: number };

/** null = no work schedule loaded: unknown, not zero. */
export function progressOf(acts: Act[], today: string): Progress | null {
  if (!acts.length) return null;
  const P = acts.map((a) => ({ id: a.id, weight: a.weight, start: a.start_date, finish: a.finish_date, bl_start: a.bl_start, bl_finish: a.bl_finish, progress: a.progress }));
  const actual = actualProject(P), planned = plannedProject(P, today);
  return {
    actual, planned, diff: Math.round((actual - planned) * 10) / 10,
    finish: acts.reduce<string | null>((m, a) => (a.finish_date && (!m || a.finish_date > m) ? a.finish_date : m), null),
    late: acts.filter((a) => Number(a.progress) < 100 && !!a.finish_date && a.finish_date < today).length,
  };
}

export type Money = { currency: string; total: number };
/** Value of placed orders per currency, largest first. Drafts and cancelled orders do not count, nor does a blanket agreement: its release orders do. Currencies are never added up. */
export function orderValue(pos: { status: string; currency: string | null; net_total: number | string | null; is_blanket?: boolean | null }[]): Money[] {
  const m = new Map<string, number>();
  for (const p of pos) if (['approved', 'closed'].includes(p.status) && !p.is_blanket && p.net_total !== null) m.set(p.currency ?? '—', (m.get(p.currency ?? '—') ?? 0) + Number(p.net_total));
  return [...m].map(([currency, total]) => ({ currency, total })).filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
}

/** Requisition line stages in which the material is not in the warehouse yet; the same list the 6-week plan uses. */
export const NOT_IN_YET = ['mr_approval', 'mr_approved', 'rfq', 'awarded', 'po_approval', 'ordered', 'shipped', 'qc_hold'];

/** Most behind first; projects without a schedule at the end. */
export const byDelay = <T extends { progress: Progress | null }>(rows: T[]) => [...rows].sort((a, b) => (a.progress?.diff ?? Infinity) - (b.progress?.diff ?? Infinity) || 0);
