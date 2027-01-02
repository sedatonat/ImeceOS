import { fmtNum } from './format';
// Supply Chain module: one line list for the whole chain, from requisition to warehouse (server + client, no I/O here).
import { L, tx, uiLocale } from './tx';

export type Station = 'mr_approval' | 'mr_approved' | 'rfq' | 'po_approval' | 'ordered' | 'shipped' | 'qc_hold' | 'received';
export const STATIONS: Station[] = ['mr_approval', 'mr_approved', 'rfq', 'po_approval', 'ordered', 'shipped', 'qc_hold', 'received'];
export const STATION: Record<Station, string> = L({
  mr_approval: 'MR approval', mr_approved: 'To be quoted', rfq: 'Out for quotes', po_approval: 'Order approval',
  ordered: 'On order', shipped: 'In transit', qc_hold: 'Quality check', received: 'In warehouse',
});

/** One row of the supply_lines() database function (0115). */
export type RawLine = {
  id: string; mr_id: string; mr: string; job: string | null; description: string; stage: string; ros: string | null; qty: number; unit: string;
  /** set since 0116 */
  buyer_id?: string | null;
  buyer: string | null; rfq: string | null; po_id: string | null; po: string | null; vendor_id: string | null; vendor: string | null; shipment: string | null;
  usd: number | null; lead: number | null; po_age: number | null;
};
export type RawSupply = { lead: number | null; to_po: number | null; lines: RawLine[] };
export type SupplyLine = RawLine & {
  station: Station; open: boolean;
  /** days until needed on site (negative: the date has passed); null when no date was given */
  due: number | null;
  /** estimated days until the material reaches the warehouse */
  left: number;
  /** due − left; negative: it will not make it */
  slack: number | null;
  late: boolean; risk: boolean;
};
export type ProjectName = { job: string; name: string };
/** Lines of one project at one station, as counted by supply_overview() (0192). */
export type SupplyCell = { job: string | null; station: Station; n: number; late: number; risk: number; usd: number; late_usd: number; risk_usd: number };
/** The stages of the database behind a station. */
export const stagesOf = (s: Station): string[] => (s === 'po_approval' ? ['awarded', 'po_approval'] : [s]);
export const OPEN_STATIONS = (['mr_approval', 'mr_approved', 'rfq', 'po_approval', 'ordered', 'shipped', 'qc_hold'] as Station[]);

const DAY = 86_400_000;
/** Whole days from one YYYY-MM-DD to another. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY);
export const addDays = (day: string, n: number) => new Date(Date.parse(day.slice(0, 10)) + n * DAY).toISOString().slice(0, 10);

// Used only until the organisation has its own averages.
const TO_PO = 25, LEAD = 35;
const IN_TRANSIT = 7, IN_QC = 4, PO_APPROVAL = 3, MIN_ORDERED = 6;

/** Days still needed at a station: the organisation's own request-to-order and vendor lead averages. */
export function daysLeft(station: Station, l: Pick<RawLine, 'lead' | 'po_age'>, avg: { lead: number; to_po: number }): number {
  const own = l.lead ?? avg.lead;
  switch (station) {
    case 'mr_approval': return Math.round(avg.to_po + avg.lead);
    case 'mr_approved': return Math.round(avg.to_po * 0.85 + avg.lead);
    case 'rfq': return Math.round(avg.to_po * 0.5 + avg.lead);
    case 'po_approval': return Math.round(PO_APPROVAL + own);
    case 'ordered': return Math.round(Math.max(MIN_ORDERED, own - (l.po_age ?? own / 2)));
    case 'shipped': return IN_TRANSIT;
    case 'qc_hold': return IN_QC;
    default: return 0;
  }
}

export function supplyLines(raw: RawSupply, today: string): SupplyLine[] {
  const avg = { lead: raw.lead ?? LEAD, to_po: raw.to_po ?? TO_PO };
  return raw.lines.map((l) => {
    const station = (l.stage === 'awarded' ? 'po_approval' : l.stage) as Station;
    const open = station !== 'received', left = daysLeft(station, l, avg);
    const due = l.ros ? daysBetween(today, l.ros) : null, slack = due === null ? null : due - left;
    const late = open && due !== null && due < 0;
    return { ...l, station, open, left, due, slack, late, risk: open && !late && slack !== null && slack < 0 };
  });
}

/** Most urgent first: overdue lines by how late they are, then by slack; lines without a date last. */
export const urgency = (l: Pick<SupplyLine, 'late' | 'due' | 'slack'>) => (l.late ? (l.due ?? 0) - 10_000 : l.slack ?? 10_000);
export const byUrgency = (a: SupplyLine, b: SupplyLine) => urgency(a) - urgency(b);
export const total = <T,>(xs: T[], f: (x: T) => number | null | undefined) => xs.reduce((s, x) => s + (f(x) ?? 0), 0);

// ── Scenario desk ─────────────────────────────────────────────────────────────
/** vendor: lead time change in %; transit: extra days on the way; approval / receiving: days gained. */
export type Scenario = { vendor: number; transit: number; approval: number; receiving: number };
export const NO_CHANGE: Scenario = { vendor: 0, transit: 0, approval: 0, receiving: 0 };
export const SCENARIO_RANGE: Record<keyof Scenario, [number, number]> = { vendor: [-30, 60], transit: [-3, 30], approval: [0, 12], receiving: [0, 6] };
const BEFORE_ORDER: Station[] = ['mr_approval', 'mr_approved', 'rfq', 'po_approval'];

/** Slack of an open line if the scenario came true; null when the line has no need date. */
export function scenarioSlack(l: SupplyLine, s: Scenario, avgLead: number): number | null {
  if (l.due === null) return null;
  const before = BEFORE_ORDER.includes(l.station);
  let left = l.left;
  if (before) left += (s.vendor / 100) * (l.lead ?? avgLead);
  else if (l.station === 'ordered') left += (s.vendor / 100) * l.left;
  if (l.station !== 'qc_hold') left += s.transit;
  if (before) left -= s.approval;
  left -= l.station === 'qc_hold' ? Math.min(3, s.receiving) : s.receiving * 0.5;
  return Math.round(l.due - Math.max(0, left));
}

// ── Scorecard ─────────────────────────────────────────────────────────────────
export type Direction = 'higher' | 'lower';
export type Health = 'good' | 'near' | 'alarm' | 'none';
/** On target; between target and alarm line; past the alarm line. */
export function health(value: number | null, target: number, alarm: number, dir: Direction): Health {
  if (value === null) return 'none';
  if (dir === 'higher') return value >= target ? 'good' : value >= alarm ? 'near' : 'alarm';
  return value <= target ? 'good' : value <= alarm ? 'near' : 'alarm';
}
export type Limits = { target: number; alarm: number };
/** Target rows (kpi_targets) keep the alarm line as a distance from the target. */
export const limitsOf = (row: { target: number; amber_band: number; direction: string } | undefined, dir: Direction, def: Limits): Limits =>
  row ? { target: +row.target, alarm: dir === 'higher' ? +row.target - +row.amber_band : +row.target + +row.amber_band } : def;

// ── Text ──────────────────────────────────────────────────────────────────────
const n1 = (n: number, d: number) => fmtNum(n, d);
/** $38.5 M · $124 K — short amounts for cards and tables. */
export function shortUsd(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  const a = Math.abs(n), sign = n < 0 ? '-' : '';
  return a >= 999_500 ? sign + tx('${n} M', { n: n1(a / 1e6, 2) }) : a >= 1000 ? sign + tx('${n} K', { n: n1(a / 1000, 2) }) : `${sign}$${n1(a, 2)}`;
}
export const percent = (n: number | null | undefined, d = 2) => (n === null || n === undefined ? '—' : uiLocale() === 'tr-TR' ? `${n < 0 && +n.toFixed(d) !== 0 ? '-' : ''}%${n1(Math.abs(n), d)}` : `${n1(n, d)}%`);
/** 23 Dec */
export const shortDay = (day: string | null | undefined) => (day ? new Date(`${day.slice(0, 10)}T12:00:00Z`).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—');
export const weekday = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00Z`).toLocaleDateString(uiLocale(), { weekday: 'short', timeZone: 'UTC' });
export const monthName = (ym: string, style: 'short' | 'long' = 'short') => new Date(`${ym.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString(uiLocale(), { month: style, timeZone: 'UTC' });
