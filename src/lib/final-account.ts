// The final account of a subcontractor (0166). Plain functions, no database.
import { L } from './tx';

export type Claim = { id: string; kind: string; amount: number; currency: string; status: string; notes: string | null; mine: boolean };
export type Bond = { id: string; type: string; no: string | null; amount: number; currency: string; until: string | null };
/** One subcontract as `fin_final_list` gives it. `work`: measured until the last bill, without VAT; `extra`: price adjustment on top. */
export type SubRow = { po_id: string; number: string; title: string; status: string; vendor_id: string | null; vendor: string | null; project_id: string; currency: string; value: number; changes: number; asked_n: number; asked: number; work: number; extra: number; vat_pct: number; keep_rate: number; kept: number; advance_pct: number; advance: number; cut: number; due: number; paid: number; bills: number; waiting: number; last_no: number | null; last_on: string | null; claims: Claim[]; punch: number; ncr: number; bonds: Bond[] };
export type Final = { id: string; po_id: string; opened_on: string; taken_on: string | null; defects_until: string | null; keep_pct: number; theirs: number | null; agreed: number | null; agreed_on: string | null; signed_by: string | null; claims: string[]; bill_id: string | null; release_id: string | null; closed_on: string | null; owner_id: string | null; note: string | null };
export type Point = { id: string; final_id: string; what: string; theirs: number; ours: number; settled: number | null; why: string | null };
export type Stage = 'running' | 'ready' | 'open' | 'agreed' | 'billed' | 'defects' | 'release' | 'finish' | 'closed';
/** The closing bills themselves; `extra` is what the first of them added so that the work comes to the agreed amount. */
export type Bills = Map<string, { period_no: number; status: string; extra: number }>;

export const STAGE = L({ running: 'Still running', ready: 'To be closed', open: 'In work', agreed: 'Agreed', billed: 'Closing bill under way', defects: 'Defects period', release: 'Give the retention back', finish: 'Everything is paid', closed: 'Closed' }) as Record<Stage, string>;
/** What only a person can confirm. */
export const MARKS = L({ measure: 'Final measurement signed by both sides', papers: 'Drawings, test records and manuals handed over', sgk: 'No social security debt for this job', wages: 'His workers and suppliers are paid, in writing', site: 'Site cleared; cabins, tools and keys given back', release: 'Release signed: no further demands' }) as Record<string, string>;
const n = (v: unknown) => Number(v ?? 0), r2 = (v: number) => Math.round(v * 100) / 100;

export const asRow = (r: any): SubRow => ({ ...r, ...Object.fromEntries(['value', 'changes', 'asked', 'work', 'extra', 'vat_pct', 'keep_rate', 'kept', 'advance_pct', 'advance', 'cut', 'due', 'paid'].map((k) => [k, n(r[k])])), claims: (r.claims ?? []).map((c: any) => ({ ...c, amount: n(c.amount) })), bonds: (r.bonds ?? []).map((b: any) => ({ ...b, amount: n(b.amount) })) });
export const asFinal = (f: any): Final => ({ ...f, keep_pct: n(f.keep_pct), theirs: f.theirs === null ? null : n(f.theirs), agreed: f.agreed === null ? null : n(f.agreed), claims: [...(f.claims ?? []), ...(f.release_claims ?? [])] });
export const asPoint = (p: any): Point => ({ ...p, theirs: n(p.theirs), ours: n(p.ours), settled: p.settled === null ? null : n(p.settled) });

/** How much of the contract is done, 0–100. */
export const doneOf = (r: SubRow) => (r.value + r.changes > 0 ? (r.work / (r.value + r.changes)) * 100 : 0);
export function stageOf(r: SubRow, f: Final | null | undefined, bills: Bills, ended: boolean, today: string): Stage {
  if (!f) return r.bills > 0 && (ended || doneOf(r) >= 95) ? 'ready' : 'running';
  if (f.closed_on) return 'closed';
  if (f.agreed === null) return 'open';
  if (!f.bill_id) return 'agreed';
  if (bills.get(f.bill_id)?.status !== 'paid') return 'billed';
  if (f.keep_pct > 0 && !f.release_id) return f.defects_until && f.defects_until > today ? 'defects' : 'release';
  return f.keep_pct > 0 && bills.get(f.release_id!)?.status !== 'paid' ? 'release' : 'finish';
}
/** Both sides' worth of the whole work, without VAT. What they ask for beyond the listed points is not explained yet. */
export function sidesOf(r: SubRow, f: Final | null | undefined, points: Point[], bills?: Bills) {
  const base = r2(r.work + r.extra - ((f?.bill_id && bills?.get(f.bill_id)?.extra) || 0)), settled = r2(points.reduce((a, p) => a + (p.settled ?? 0), 0)), theirs = r2(points.reduce((a, p) => a + p.theirs, 0)), ours = r2(points.reduce((a, p) => a + p.ours, 0));
  const undecided = points.filter((p) => p.settled === null);
  return { base, settled, ours: r2(base + ours), agreed: r2(base + settled), undecided, unexplained: f?.theirs === null || f?.theirs === undefined ? null : r2(f.theirs - base - theirs), apart: r2(undecided.reduce((a, p) => a + (p.theirs - p.ours), 0)) };
}
export type Check = { k: 'bills' | 'changes' | 'advance' | 'punch' | 'ncr' | 'claims' | 'bonds'; ok: boolean; n: number; amount?: number };
/** What the records themselves say. A claim is a deduction, not an obstacle: it only has to be decided. */
export function checksOf(r: SubRow, f: Final | null | undefined): Check[] {
  const advance = r2((r.value * r.advance_pct) / 100 - r.advance), own = r.claims.filter((c) => !f?.claims.includes(c.id)), short = r.bonds.filter((b) => f?.defects_until && b.until && b.until < f.defects_until);
  return [{ k: 'bills', ok: r.waiting === 0, n: r.waiting }, { k: 'changes', ok: r.asked_n === 0, n: r.asked_n, amount: r.asked }, { k: 'advance', ok: advance <= 0.5, n: advance > 0.5 ? 1 : 0, amount: Math.max(0, advance) }, { k: 'punch', ok: r.punch === 0, n: r.punch }, { k: 'ncr', ok: r.ncr === 0, n: r.ncr },
    { k: 'claims', ok: own.length === 0, n: own.length }, { k: 'bonds', ok: short.length === 0, n: short.length }];
}
/** The closing bill before it is written: the work not billed yet with its VAT, the freed retention, minus what we deduct. */
export function toPay(r: SubRow, f: Final, agreed: number, claims: number) {
  const more = r2(agreed - r.work - r.extra), held = r2((r.work * f.keep_pct) / 100), back = r2(r.kept - held), vat = r2((more * r.vat_pct) / 100);
  return { more, back, held, claims: r2(claims), vat, unpaid: r2(Math.max(0, r.due - r.paid)), total: r2(more + back + vat - claims) };
}
