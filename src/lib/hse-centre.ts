// HSE centre: what must be closed now, and what the incident register teaches. Pure functions, no I/O here.
export type HseEvent = { project_id: string | null; event_type: string; event_date: string; root_cause: string | null };
export type Permit = { id: string; number: string; permit_type: string; location: string | null; project_id: string | null; valid_to: string | null };

const days = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 864e5));
/** Someone was hurt: first aid, medical treatment or lost time. */
const INJURY = ['first_aid', 'medical', 'lti'];

/** Open permits whose end time has passed, oldest first. */
export const expiredPermits = <T extends Pick<Permit, 'valid_to'>>(open: T[], now: string): T[] =>
  open.filter((p) => p.valid_to && Date.parse(p.valid_to) < Date.parse(now)).sort((a, b) => Date.parse(a.valid_to!) - Date.parse(b.valid_to!));

/** Days since the last lost time incident per project, shortest first; null = none on record, at the end. */
export function daysSinceLti<T extends { id: string }>(projects: T[], lti: { project_id: string | null; event_date: string }[], today: string): (T & { days: number | null; last: string | null })[] {
  return projects.map((p) => {
    const last = lti.filter((e) => e.project_id === p.id).reduce((m, e) => (e.event_date > m ? e.event_date : m), '') || null;
    return { ...p, last, days: last ? days(last, today) : null };
  }).sort((a, b) => (a.days === b.days ? 0 : a.days === null ? 1 : b.days === null ? -1 : a.days - b.days));
}

/** Near misses and injuries per month of the year, up to the current month. */
export function byMonth(events: HseEvent[], today: string): { month: number; near: number; injury: number }[] {
  const y = today.slice(0, 4), n = Number(today.slice(5, 7));
  return Array.from({ length: n }, (_, i) => {
    const of = events.filter((e) => e.event_date.startsWith(`${y}-${String(i + 1).padStart(2, '0')}`));
    return { month: i + 1, near: of.filter((e) => e.event_type === 'near_miss').length, injury: of.filter((e) => INJURY.includes(e.event_type)).length };
  });
}

/** Most frequent root causes; records without one are counted apart. */
export function rootCauses(events: HseEvent[], top = 6): { rows: { cause: string; n: number }[]; missing: number } {
  const m = new Map<string, number>(); let missing = 0;
  for (const e of events) { const c = e.root_cause?.trim(); if (c) m.set(c, (m.get(c) ?? 0) + 1); else missing++; }
  return { rows: [...m].map(([cause, n]) => ({ cause, n })).sort((a, b) => b.n - a.n).slice(0, top), missing };
}

/** Number of risks per likelihood × severity cell, key "likelihood,severity". */
export function riskMap(items: { likelihood: number | null; severity: number | null }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const i of items) if (i.likelihood && i.severity) m.set(`${i.likelihood},${i.severity}`, (m.get(`${i.likelihood},${i.severity}`) ?? 0) + 1);
  return m;
}
/** Same limits as the 5 × 5 matrix of the risk assessment. */
export const riskLevel = (score: number): 'danger' | 'warn' | 'gold' | 'ok' => (score >= 15 ? 'danger' : score >= 10 ? 'warn' : score >= 5 ? 'gold' : 'ok');
