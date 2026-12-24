// Commissioning and handover: how far each system is from its certificates, the steps before them, the papers of the file and the warranty time (server + client, no I/O here).
// What stands before a signature is counted in the database (cm_blocks, 0143); here it only gets its words.
import { addDays, dayDiff } from './claims';
import { CERT_ORDER } from './qaqc';
import { L, tx } from './tx';
import type { Tone } from '@/components/ui';

export type Kind = 'MC' | 'RFC' | 'RFSU' | 'PHO' | 'PAC' | 'FAC';
export const KINDS: Kind[] = ['MC', 'RFC', 'RFSU', 'PHO', 'PAC', 'FAC'];
export const KIND_NAME: Record<Kind, string> = L({ MC: 'Mechanical completion', RFC: 'Ready for commissioning', RFSU: 'Ready for start-up', PHO: 'Partial handover', PAC: 'Provisional acceptance', FAC: 'Final acceptance' });
export type What = 'punch' | 'inspection' | 'wet' | 'ncr' | 'weld' | 'weldtest' | 'step' | 'paper' | 'defect' | 'cert';
export type Block = { s: string; k: Kind; w: What; n: number; c: string | null };
export type Sys = { id: string; project_id: string; parent_id: string | null; code: string; name: string; kind: string; discipline: string | null };
export type Cert = { id: string; system_id: string; kind: Kind; number: string; status: string; signed_on: string | null };
export type Target = { system_id: string; kind: Kind; project_id: string; planned_on: string; owner_id: string | null; note: string | null };
export type State = 'signed' | 'sent' | 'ready' | 'early' | 'blocked' | 'waiting';
export type Cell = { sys: Sys; kind: Kind; state: State; planned: string | null; owner: string | null; note: string | null; cert: Cert | null; blocks: Block[]; n: number };

export const kindsOf = (kind: string) => (CERT_ORDER[kind] ?? []) as Kind[];
export const STATE_NAME: Record<State, string> = L({ signed: 'Signed', sent: 'With the employer', ready: 'Can be signed', blocked: 'Not yet', waiting: 'After the one before', early: 'Its time has not come' });
export const STATE_TONE: Record<State, Tone> = { signed: 'ok', sent: 'warn', ready: 'gold', blocked: 'danger', waiting: 'muted', early: 'muted' };

/** Nothing on record stands before a certificate long before its day either: it counts as ready only this many days ahead. */
const READY = 60;
/** Every certificate of every system with its day and what stands before it. */
export function cells(systems: Sys[], certs: Cert[], targets: Target[], blocks: Block[], today: string): Cell[] {
  const cert = new Map<string, Cert>(), day = new Map(targets.map((t) => [`${t.system_id}:${t.kind}`, t])), stop = new Map<string, Block[]>();
  for (const c of certs) if (c.status !== 'VOID') { const k = `${c.system_id}:${c.kind}`, had = cert.get(k); if (!had || had.status === 'REJECTED') cert.set(k, c); }
  for (const b of blocks) { const k = `${b.s}:${b.k}`; stop.set(k, [...(stop.get(k) ?? []), b]); }
  return systems.flatMap((sys) => kindsOf(sys.kind).map((kind) => {
    const k = `${sys.id}:${kind}`, c = cert.get(k) ?? null, t = day.get(k), xs = c?.status === 'SIGNED' ? [] : stop.get(k) ?? [], real = xs.filter((b) => b.w !== 'cert');
    const state: State = c?.status === 'SIGNED' ? 'signed' : c?.status === 'SUBMITTED' ? 'sent' : !xs.length ? (t && t.planned_on <= addDays(today, READY) ? 'ready' : 'early') : real.length ? 'blocked' : 'waiting';
    return { sys, kind, state, planned: t?.planned_on ?? null, owner: t?.owner_id ?? null, note: t?.note ?? null, cert: c, blocks: xs, n: real.reduce((a, b) => a + b.n, 0) };
  }));
}
export const isLate = (c: Pick<Cell, 'state' | 'planned'>, today: string) => c.state !== 'signed' && !!c.planned && c.planned < today;
/** The certificate each system goes for now: the first one that is not signed. */
export function nextOf(all: Cell[]): Cell[] {
  const by = new Map<string, Cell>();
  for (const c of all) if (c.state !== 'signed' && !by.has(c.sys.id)) by.set(c.sys.id, c);
  return [...by.values()];
}
/** One obstacle in words, and where it is worked off. */
export function blockText(b: Block): string {
  switch (b.w) {
    case 'punch': return tx('{n} open punch items ({c})', { n: b.n, c: b.c ?? '' });
    case 'inspection': return tx('{n} inspections without a good result', { n: b.n });
    case 'wet': return tx('{n} inspections without the signed paper', { n: b.n });
    case 'ncr': return tx('{n} open non-conformities', { n: b.n });
    case 'weld': return tx('{n} welds not accepted', { n: b.n });
    case 'weldtest': return tx('{n} weld tests owed', { n: b.n });
    case 'step': return tx('{n} commissioning steps open', { n: b.n });
    case 'paper': return tx('{n} papers missing', { n: b.n });
    case 'defect': return tx('{n} open defects', { n: b.n });
    default: return tx('{c} is not signed', { c: KIND_NAME[b.c as Kind] ?? b.c ?? '' });
  }
}
export function blockHref(b: Block, sys: Pick<Sys, 'id' | 'project_id'>): string {
  const p = sys.project_id;
  switch (b.w) {
    case 'punch': return `/app/qaqc/punch?s=open&sys=${sys.id}`;
    case 'inspection': case 'wet': return `/app/qaqc/inspections?tab=open&sys=${sys.id}`;
    case 'ncr': return `/app/site/ncr?p=${p}`;
    case 'weld': return `/app/qaqc/welds?p=${p}&t=joints&sys=${sys.id}`;
    case 'weldtest': return `/app/qaqc/welds?p=${p}`;
    case 'step': return `/app/completions/weeks?p=${p}&sys=${sys.id}`;
    case 'paper': return `/app/completions/file?p=${p}&sys=${sys.id}`;
    case 'defect': return `/app/completions/warranty?p=${p}`;
    default: return `/app/completions?p=${p}&s=${sys.id}&k=${b.c}`;
  }
}

// ── Steps, week by week ──
export type Step = {
  id: string; project_id: string; system_id: string; stage: Kind; sort: number; title: string; planned_on: string; first_on: string; done_on: string | null; result: 'pass' | 'fail' | null; tries: number;
  witness: 'none' | 'consultant' | 'client' | 'authority'; vendor_id: string | null; owner_id: string | null; note: string | null;
};
export const WITNESS: Record<Step['witness'], string> = L({ none: 'Nobody has to', consultant: 'Consultant', client: 'Employer', authority: 'Public authority' });
export type SState = 'done' | 'late' | 'again' | 'plan';
export const stepState = (s: Pick<Step, 'result' | 'planned_on'>, today: string): SState => (s.result === 'pass' ? 'done' : s.planned_on < today ? 'late' : s.result === 'fail' ? 'again' : 'plan');
export const SSTATE_NAME: Record<SState, string> = L({ done: 'Passed', late: 'Late', again: 'Failed, to be tried again', plan: 'Planned' });
export const SSTATE_TONE: Record<SState, Tone> = { done: 'ok', late: 'danger', again: 'warn', plan: 'muted' };
/** Monday of the week a day is in. */
export const monday = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
export const stepDay = (s: Pick<Step, 'result' | 'planned_on' | 'done_on'>) => (s.result === 'pass' ? s.done_on! : s.planned_on);

/** What is usually tried before each certificate, by discipline: days are counted back from the certificate's day. */
type Usual = { stage: Kind; title: string; before: number; witness?: Step['witness'] };
const LINES: Record<string, Usual[]> = L({
  ELE: [{ stage: 'MC', title: 'Insulation test of cables', before: 14 }, { stage: 'MC', title: 'Earthing resistance measurement', before: 10, witness: 'consultant' }, { stage: 'RFC', title: 'Protection relay tests', before: 10 }, { stage: 'RFC', title: 'Panels energised', before: 3, witness: 'client' }, { stage: 'RFSU', title: 'Generator and transfer test under load', before: 7, witness: 'client' }],
  PIP: [{ stage: 'MC', title: 'Pressure test', before: 14, witness: 'consultant' }, { stage: 'MC', title: 'Flushing and cleaning', before: 5 }, { stage: 'RFC', title: 'Pump alignment and rotation check', before: 7 }, { stage: 'RFSU', title: 'Pumps run 72 hours', before: 5, witness: 'client' }],
  MEC: [{ stage: 'MC', title: 'Pressure test', before: 14, witness: 'consultant' }, { stage: 'MC', title: 'Alignment and bolts checked', before: 7 }, { stage: 'RFC', title: 'First run without load', before: 7 }, { stage: 'RFSU', title: 'Run under load', before: 7, witness: 'client' }],
  FPR: [{ stage: 'MC', title: 'Pressure test of the sprinkler lines', before: 14, witness: 'consultant' }, { stage: 'RFC', title: 'Fire pump test', before: 7, witness: 'client' }, { stage: 'RFSU', title: 'Fire scenario test with all systems', before: 5, witness: 'authority' }],
  HVAC: [{ stage: 'MC', title: 'Duct leakage test', before: 14 }, { stage: 'RFC', title: 'Fans and units run', before: 7 }, { stage: 'RFSU', title: 'Air and water balancing', before: 7, witness: 'consultant' }],
  INS: [{ stage: 'MC', title: 'Loop check', before: 10 }, { stage: 'RFC', title: 'Signals checked point by point', before: 7 }, { stage: 'RFSU', title: 'Whole system tested together', before: 5, witness: 'client' }],
  BUILDING: [{ stage: 'PHO', title: 'Walk through all rooms', before: 21 }, { stage: 'PHO', title: 'Lift test and registration', before: 14, witness: 'authority' }, { stage: 'PAC', title: 'Water test of roof and wet rooms', before: 30 }, { stage: 'PAC', title: 'Acceptance walk with the employer', before: 7, witness: 'client' }],
  INFRA: [{ stage: 'PHO', title: 'Camera inspection of the drains', before: 21 }, { stage: 'PHO', title: 'Compaction and level check', before: 14, witness: 'consultant' }, { stage: 'PAC', title: 'Acceptance walk with the employer', before: 7, witness: 'client' }],
});
export const usualSteps = (sys: Pick<Sys, 'kind' | 'discipline'>): Usual[] => (sys.kind === 'BUILDING' || sys.kind === 'INFRA' ? LINES[sys.kind] : LINES[sys.discipline ?? ''] ?? LINES.MEC);

// ── The handover file ──
export type PKind = 'asbuilt' | 'report' | 'manual' | 'warranty' | 'spares' | 'training' | 'permit' | 'other';
export type Paper = { id: string; project_id: string; system_id: string | null; stage: Kind; kind: PKind; title: string; needed_on: string | null; vendor_id: string | null; owner_id: string | null; document_id: string | null; received_on: string | null; accepted_on: string | null; note: string | null };
export const PKIND_NAME: Record<PKind, string> = L({ asbuilt: 'As-built drawing', report: 'Test report', manual: 'Operation and maintenance manual', warranty: 'Warranty certificate', spares: 'Spare parts and keys', training: 'Training record', permit: 'Official paper', other: 'Other' });
export type PState = 'missing' | 'check' | 'done';
export const paperState = (p: Pick<Paper, 'received_on' | 'accepted_on'>): PState => (p.accepted_on ? 'done' : p.received_on ? 'check' : 'missing');
export const PSTATE_NAME: Record<PState, string> = L({ missing: 'Not here yet', check: 'Here, to be checked', done: 'Accepted' });
export const PSTATE_TONE: Record<PState, Tone> = { missing: 'warn', check: 'gold', done: 'ok' };
/** The papers nearly every project is asked for. `of`: for each system, or once for the whole project. */
export const USUAL_PAPERS: { kind: PKind; title: string; of: 'system' | 'project' }[] = L([
  { kind: 'asbuilt', title: 'As-built drawings', of: 'system' }, { kind: 'manual', title: 'Operation and maintenance manual', of: 'system' }, { kind: 'warranty', title: 'Warranty certificates of the devices', of: 'system' }, { kind: 'report', title: 'Test and commissioning reports', of: 'system' },
  { kind: 'spares', title: 'Spare parts list and keys handed over', of: 'system' }, { kind: 'training', title: 'Training of the operating staff', of: 'system' },
  { kind: 'permit', title: 'Occupancy permit', of: 'project' }, { kind: 'permit', title: 'Fire brigade report', of: 'project' }, { kind: 'permit', title: 'Lift registration certificates', of: 'project' }, { kind: 'permit', title: 'Social security clearance', of: 'project' }, { kind: 'permit', title: 'Energy identity certificate', of: 'project' }]);
export type FileCount = { system_id: string; inspections: number; inspections_ok: number; punch: number; punch_ok: number; steps: number; steps_ok: number; welds: number; welds_ok: number; certs: number; drawings: number; drawings_ok: number };

// ── Warranty time ──
export type DStatus = 'open' | 'given' | 'fixed' | 'closed' | 'refused';
export type Defect = {
  id: string; project_id: string; number: string; system_id: string | null; location_id: string | null; place: string | null; title: string; detail: string | null; reported_on: string; reported_by: string | null; urgent: boolean; vendor_id: string | null; owner_id: string | null;
  due_on: string | null; status: DStatus; given_on: string | null; fixed_on: string | null; closed_on: string | null; closing_note: string | null;
};
export const DSTATUS_NAME: Record<DStatus, string> = L({ open: 'New', given: 'With the firm', fixed: 'Repaired, to be shown', closed: 'Closed', refused: 'Not ours' });
export const DSTATUS_TONE: Record<DStatus, Tone> = { open: 'danger', given: 'warn', fixed: 'gold', closed: 'ok', refused: 'muted' };
export const isOpen = (d: Pick<Defect, 'status'>) => d.status === 'open' || d.status === 'given' || d.status === 'fixed';
export const defectLate = (d: Pick<Defect, 'status' | 'due_on'>, today: string) => (d.status === 'open' || d.status === 'given') && !!d.due_on && d.due_on < today;
/** A day some months later; the 31st becomes the last day of a shorter month. */
export function addMonths(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`), end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0));
  return new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), Math.min(d.getUTCDate(), end.getUTCDate()))).toISOString().slice(0, 10);
}
export type Warranty = { project_id: string; from: string; until: string; months: number; signed: number; systems: number; final: number; left: number; share: number };
/** The warranty time of a project runs from the last provisional acceptance; while some systems are still open it runs from the first one that was accepted. */
export function warranty(project_id: string, cs: Cell[], months: number | null, today: string): Warranty | null {
  const pac = cs.filter((c) => c.kind === 'PAC' && !c.sys.parent_id), days = pac.filter((c) => c.state === 'signed' && c.cert?.signed_on).map((c) => c.cert!.signed_on!).sort();
  if (!days.length) return null;
  const from = days[days.length - 1], m = months ?? 12, until = addMonths(from, m), all = Math.max(1, dayDiff(from, until));
  return { project_id, from, until, months: m, signed: days.length, systems: pac.length, final: cs.filter((c) => c.kind === 'FAC' && !c.sys.parent_id && c.state === 'signed').length, left: dayDiff(today, until), share: Math.min(100, Math.max(0, (dayDiff(from, today) / all) * 100)) };
}
