// Logistics pages: corridors, arrival calendar, document check, freight analysis, site gate. Pure calculations.
import { daysBetween, total } from './supply-chain';

export type Trip = {
  code: string; job: string; lane: string; km: number; done: number; load: string; status: string; origin: string; destination: string; place: string;
  /** estimated arrival as reported; it may lie in the past for a vehicle that has not arrived */
  eta: string | null; contractEta: string | null; ros: string | null; slot: string | null; lastPing: string | null;
  freight: number | null; oog: boolean; docs: string[] | null; crosses: boolean; cargo: string; kg: number; carrier: string | null;
};
export const isOpen = (t: Trip) => t.status !== 'UNLOADED';
const HELD = new Set(['DELAYED', 'CUSTOMS', 'BORDER']);
export const isHeld = (t: Trip) => HELD.has(t.status);
/** The estimated date is behind us and the vehicle is still not there. */
export const etaPassed = (t: Trip, today: string) => isOpen(t) && t.status !== 'ARRIVED' && !!t.eta && t.eta < today;
/** Days between arrival and the day needed on site; an arrival in the past counts as today for a vehicle still under way. */
export function margin(t: Trip, today: string): number | null {
  if (!t.ros || !t.eta) return null;
  return daysBetween(etaPassed(t, today) ? today : t.eta, t.ros);
}
export const isLate = (t: Trip, today: string) => (margin(t, today) ?? 0) < 0;

// ── Corridors ─────────────────────────────────────────────────────────────────
/** "Gebze → Bakü → (feribot) Aktau → Almatı" → its stops */
export const stopsOf = (lane: string) => lane.replace(/\(feribot\)\s*(→\s*)?/g, '').split('→').map((s) => s.trim()).filter(Boolean);
export type Lane = { lane: string; stops: string[]; km: number; trips: Trip[]; late: number; delay: number | null };
/** Open trips by lane; lanes with the most late vehicles first. */
export function lanes(trips: Trip[], today: string): Lane[] {
  const by = new Map<string, Trip[]>();
  for (const t of trips) if (isOpen(t)) by.set(t.lane, [...(by.get(t.lane) ?? []), t]);
  return [...by].map(([lane, ts]): Lane => {
    const known = ts.filter((t) => t.eta && t.contractEta);
    return { lane, stops: stopsOf(lane), km: ts[0].km, trips: ts, late: ts.filter((t) => isLate(t, today)).length, delay: known.length ? total(known, (t) => daysBetween(t.contractEta!, t.eta!)) / known.length : null };
  }).sort((a, b) => b.late - a.late || b.trips.length - a.trips.length || a.lane.localeCompare(b.lane));
}

// ── Arrival calendar ──────────────────────────────────────────────────────────
/** Vehicles a site can unload in one day before the calendar warns. */
export const DAY_CAPACITY = 3;
/** The day a vehicle takes on the calendar: the agreed day, else the estimated arrival. null = no usable date. */
export const calendarDay = (t: Trip, today: string) => (t.status === 'ARRIVED' || t.status === 'UNLOADED' ? null : t.slot && t.slot >= today ? t.slot : t.eta && t.eta >= today ? t.eta : null);

// ── Document check ────────────────────────────────────────────────────────────
/** Stored names (as kept on the trip). The first four are needed on every checked trip. */
export const DOCS = ['CMR / e-CMR', 'Ticari fatura', 'Paket listesi', 'Taşıma PO (call-off)', 'T1 transit beyannamesi', 'Gabari izin belgesi', 'Güzergâh etüdü', 'Kaldırma planı'] as const;
export type Doc = (typeof DOCS)[number];
export const needs = (t: Trip, d: Doc) => { const i = DOCS.indexOf(d); return i < 4 || (i === 4 ? t.crosses : t.oog); };
export const hasDoc = (t: Trip, d: Doc) => !!t.docs?.includes(d);
export const missing = (t: Trip) => DOCS.filter((d) => needs(t, d) && !hasDoc(t, d));
/** Trips that cross a border or already keep a document list; most missing first, then the earliest arrival. */
export const checked = (trips: Trip[]) => trips.filter((t) => isOpen(t) && (t.crosses || t.docs !== null))
  .sort((a, b) => missing(b).length - missing(a).length || (a.eta ?? '9').localeCompare(b.eta ?? '9') || a.code.localeCompare(b.code));

// ── Freight ───────────────────────────────────────────────────────────────────
export type Priced = Trip & { freight: number; rate: number; peer: number | null; over: boolean };
const MIN_PEERS = 3, TOLERANCE = 1.1;
/** Price per km of every trip against trips on the same lane with the same load type; part and full loads are never compared with each other. */
export function priced(trips: Trip[]): Priced[] {
  const ok = trips.filter((t): t is Trip & { freight: number } => !!t.freight && t.km > 0), sum = new Map<string, { n: number; f: number; km: number }>();
  const key = (t: Trip) => `${t.lane}|${t.load}`;
  for (const t of ok) { const s = sum.get(key(t)) ?? { n: 0, f: 0, km: 0 }; s.n++; s.f += t.freight; s.km += t.km; sum.set(key(t), s); }
  return ok.map((t) => { const s = sum.get(key(t))!, rate = t.freight / t.km, peer = s.n >= MIN_PEERS ? s.f / s.km : null; return { ...t, rate, peer, over: peer !== null && rate > peer * TOLERANCE }; });
}
/** What the expensive trips cost above the average of their peers. */
export const overpaid = (xs: Priced[]) => total(xs.filter((t) => t.over), (t) => (t.rate - t.peer!) * t.km);
export type FreightRow = { id: string; name: string; n: number; km: number; perKm: number; perTon: number | null; min: number; max: number; freight: number; index: number | null };
/** Totals by lane or carrier. index: paid amount against what the peers' rate would give, 100 = the same. */
export function freightRows(xs: Priced[], of: (t: Priced) => string | null): FreightRow[] {
  const by = new Map<string, Priced[]>();
  for (const t of xs) { const k = of(t); if (k) by.set(k, [...(by.get(k) ?? []), t]); }
  return [...by].map(([name, ts]): FreightRow => {
    const freight = total(ts, (t) => t.freight), km = total(ts, (t) => t.km), kg = total(ts, (t) => t.kg), peers = ts.filter((t) => t.peer !== null), fair = total(peers, (t) => t.peer! * t.km);
    return { id: name, name, n: ts.length, km: Math.round(km / ts.length), perKm: freight / km, perTon: kg ? freight / (kg / 1000) : null, min: Math.min(...ts.map((t) => t.rate)), max: Math.max(...ts.map((t) => t.rate)), freight, index: fair ? (total(peers, (t) => t.freight) / fair) * 100 : null };
  }).sort((a, b) => b.freight - a.freight);
}

// ── Site gate ─────────────────────────────────────────────────────────────────
export type GateVisit = { id: string; number: string; site: string; day: string; hour: number; wait: number; free: number; waiting: boolean };
export type GateSite = { site: string; visits: GateVisit[]; avg: number; over: number; excess: number };
/** Sites by minutes past the free time per vehicle; the worst first. */
export function gateSites(visits: GateVisit[]): GateSite[] {
  const by = new Map<string, GateVisit[]>();
  for (const v of visits) by.set(v.site, [...(by.get(v.site) ?? []), v]);
  return [...by].map(([site, vs]): GateSite => ({ site, visits: vs, avg: total(vs, (v) => v.wait) / vs.length, over: vs.filter((v) => v.wait > v.free).length, excess: total(vs, (v) => Math.max(0, v.wait - v.free)) }))
    .sort((a, b) => b.excess / b.visits.length - a.excess / a.visits.length);
}
const STEPS = [0, 30, 60, 90, 120, 150];
export const waitBands = (visits: GateVisit[]) => STEPS.map((from, i) => ({ from, to: STEPS[i + 1] ?? null, n: visits.filter((v) => v.wait >= from && v.wait < (STEPS[i + 1] ?? Infinity)).length }));
export function byHour(visits: GateVisit[]) {
  if (!visits.length) return [];
  const hs = visits.map((v) => v.hour), a = Math.min(...hs), b = Math.max(...hs);
  return Array.from({ length: b - a + 1 }, (_, i) => { const at = visits.filter((v) => v.hour === a + i); return { hour: a + i, n: at.length, wait: at.length ? total(at, (v) => v.wait) / at.length : null }; });
}
