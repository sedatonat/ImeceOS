import { addDays, dayDiff } from './claims';
import { L, tx } from './tx';

// The papers before the occupancy permit (0164): pure calculations, no I/O.

export type Permit = { id: string; set_id: string; sort: number; title: string; office: string | null; days: number; after: string[]; asked_on: string | null; returned_on: string | null; got_on: string | null; ref_no: string | null; owner_id: string | null; note: string | null };
export type PermitSet = { id: string; project_id: string; title: string; target_on: string | null; note: string | null };
export type Move = { id: string; permit_id: string; kind: 'asked' | 'returned' | 'got' | 'back'; on_day: string; note: string | null; by_user: string | null };
export const MOVE_NAME: Record<Move['kind'], string> = L({ asked: 'Asked for', returned: 'Sent back by the office', got: 'The paper is there', back: 'Taken one step back' });
/** got: there · asked: at the office · over: at the office longer than usual · returned: sent back, has to be asked for again · now: can be asked for today · waits: another paper has to come first. */
export type PState = 'got' | 'asked' | 'over' | 'returned' | 'now' | 'waits';
export const PSTATE_NAME: Record<PState, string> = L({ got: 'There', asked: 'At the office', over: 'Longer than usual', returned: 'Sent back', now: 'Can be asked for today', waits: 'Waits for another paper' });
export const PSTATE_TONE: Record<PState, 'ok' | 'info' | 'danger' | 'gold' | 'muted'> = { got: 'ok', asked: 'info', over: 'danger', returned: 'danger', now: 'gold', waits: 'muted' };
export type Step = { p: Permit; state: PState; level: number; from: string; to: string; waits: Permit[]; over: number; decides: boolean };
export type Chain = { steps: Step[]; got: number; done: boolean; ends: string | null; late: number | null; key: Step | null };

/** When can the last paper be there? Every open paper takes its usual time, and none can be asked for before those it needs. */
export function chainOf(rows: Permit[], today: string, target: string | null): Chain {
  const by = new Map(rows.map((r) => [r.id, r])), out = new Map<string, Step>(), open = new Set<string>();
  const visit = (r: Permit): Step => {
    const known = out.get(r.id);
    if (known) return known;
    open.add(r.id);
    const before = r.after.map((id) => by.get(id)).filter((x): x is Permit => !!x && !open.has(x.id)).map(visit), waits = before.filter((s) => s.state !== 'got'), level = before.length ? Math.max(...before.map((s) => s.level)) + 1 : 0;
    const ready = waits.reduce((a, s) => (s.to > a ? s.to : a), today), over = r.asked_on && !r.got_on ? Math.max(0, dayDiff(addDays(r.asked_on, r.days), today)) : 0;
    const from = r.got_on ? r.asked_on ?? r.got_on : r.asked_on ?? ready, usual = addDays(from, r.days), to = r.got_on ?? (r.asked_on ? (usual < ready ? ready : usual) : usual);
    const state: PState = r.got_on ? 'got' : r.asked_on ? (over ? 'over' : 'asked') : waits.length ? 'waits' : r.returned_on ? 'returned' : 'now';
    open.delete(r.id);
    const step = { p: r, state, level, from, to, waits: waits.map((s) => s.p), over, decides: false };
    out.set(r.id, step);
    return step;
  };
  const steps = [...rows].sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title, 'tr')).map(visit).sort((a, b) => a.level - b.level || a.p.sort - b.p.sort || a.p.title.localeCompare(b.p.title, 'tr')), left = steps.filter((s) => s.state !== 'got'), done = rows.length > 0 && !left.length;
  const last = (done ? steps : left).reduce<Step | null>((a, s) => (!a || s.to > a.to || (s.to === a.to && s.level > a.level) ? s : a), null);
  // From the last paper back to the one that decides the day now
  let key: Step | null = done ? null : last;
  for (let s = key; s; ) { s.decides = true; key = s; const next: Step | null = s.waits.map((p) => out.get(p.id)!).reduce<Step | null>((a, x) => (!a || x.to > a.to ? x : a), null); s = next && !next.decides ? next : null; }
  return { steps, got: steps.length - left.length, done, ends: last?.to ?? null, late: target && last ? dayDiff(target, last.to) : null, key };
}
/** Open papers that somebody can move today: asked for too long ago, sent back, or not asked for although nothing stands before them. */
export const toDo = (c: Chain) => c.steps.filter((s) => ['over', 'returned', 'now'].includes(s.state)).sort((a, b) => (a.decides ? 0 : 1) - (b.decides ? 0 : 1) || b.over - a.over || a.p.sort - b.p.sort);

export type Draft = { title: string; office: string; days: number; after: number[] };
export type Template = 'tr' | 'any' | 'none';
export const TEMPLATE_NAME: Record<Template, string> = L({ tr: 'Türkiye: occupancy permit of a building', any: 'Another country: general list', none: 'Start with an empty list' });
/** A start, not the law: every office asks for a little more or less. */
export function draftOf(t: Template): Draft[] {
  const row = (title: string, office: string, days: number, after: number[] = []): Draft => ({ title, office, days, after });
  if (t === 'tr') return [
    row(tx('Completion report of the building inspection'), tx('Building inspection firm'), 10), row(tx('Lift acceptance and registration'), tx('Inspection body, municipality'), 20), row(tx('Fire brigade approval'), tx('Fire brigade'), 15), row(tx('Energy performance certificate'), tx('Certificate expert'), 5),
    row(tx('Approval of the water and sewage connection'), tx('Water authority'), 20), row(tx('Acceptance of the electrical installation'), tx('Electricity distributor'), 25), row(tx('Approval of the gas installation'), tx('Gas distributor'), 15), row(tx('Approval of the telecom installation'), tx('Telecom operator'), 10),
    row(tx('Shelter report'), tx('Civil defence'), 10), row(tx('Check of road level, parking and garden'), tx('Municipality'), 10), row(tx('Social security clearance'), tx('Social Security Institution'), 30, [0]), row(tx('Tax office clearance'), tx('Tax office'), 7, [0]), row(tx('Property tax and municipal fees paid'), tx('Municipality'), 3, [0]),
    row(tx('Check on site by the municipality'), tx('Municipality'), 10, [1, 2, 4, 5, 6, 7, 8, 9]), row(tx('Occupancy permit'), tx('Municipality'), 15, [3, 10, 11, 12, 13]),
  ];
  if (t === 'any') return [
    row(tx('As-built drawings accepted'), tx('Employer, designer'), 15), row(tx('Fire authority approval'), tx('Fire authority'), 20), row(tx('Lift acceptance'), tx('Inspection body'), 15), row(tx('Acceptance of the electrical installation'), tx('Electricity distributor'), 20), row(tx('Approval of the water and sewage connection'), tx('Water authority'), 20),
    row(tx('Energy performance certificate'), tx('Certificate expert'), 5), row(tx('Check on site by the authority'), tx('Building authority'), 10, [0, 1, 2, 3, 4]), row(tx('Occupancy permit'), tx('Building authority'), 15, [5, 6]),
  ];
  return [];
}
