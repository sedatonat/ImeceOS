import { tx, L, uiLocale } from './tx';
import { pctText } from './format';
// Equipment · dictionary and calculation helpers. The code base is English (G-07); Turkish lives in the locale files.

export const GROUPS: Record<string, string> = L({ HEAVY: 'Heavy machinery', LIFT: 'Lifting', POWER: 'Power · air · welding', TRANSPORT: 'Transport', TOOL: 'Small tools · measuring' });
export const OWNERSHIP: Record<string, string> = L({ OWN: 'Owned', RENT: 'Rented', RENT_WET: 'Rented (with operator)', SUBCON: 'Subcontractor' });
export const STATUS: Record<string, { l: string; c: string }> = L({
  AVAILABLE: { l: 'Idle (yard)', c: 'border-ok/50 text-ok' },
  ASSIGNED: { l: 'On project', c: 'border-gold/50 text-gold' },
  IN_TRANSIT: { l: 'On the road', c: 'border-accent/50 text-accent' },
  BREAKDOWN: { l: 'Broken down', c: 'border-danger/60 text-danger' },
  SERVICE: { l: 'In service', c: 'border-warn/60 text-warn' },
  DISPOSED: { l: 'Disposed', c: 'border-border text-muted' },
});
export const BASIS: Record<string, string> = L({ HOUR: 'Hour', DAY: 'Day', MONTH: 'Month', WEEK: 'Week' });
export const REQ_STATUS: Record<string, { l: string; c: string }> = L({
  REQUESTED: { l: 'Request pending', c: 'border-warn/60 text-warn' }, APPROVED: { l: 'Request approved', c: 'border-gold/50 text-gold' }, PARTIAL: { l: 'Partially', c: 'border-gold/50 text-gold' },
  FULFILLED: { l: 'Fulfilled', c: 'border-ok/50 text-ok' }, REJECTED: { l: 'Request refused', c: 'border-danger/60 text-danger' }, CANCELLED: { l: 'Canceled', c: 'border-border text-muted' },
});
export const ASG_STATUS: Record<string, { l: string; c: string }> = L({
  PLANNED: { l: 'Booked', c: 'border-border text-muted' }, MOBILIZING: { l: 'Mobilizing', c: 'border-accent/50 text-accent' }, ON_SITE: { l: 'On site', c: 'border-gold/50 text-gold' },
  DEMOBILIZING: { l: 'Demobilizing', c: 'border-accent/50 text-accent' }, RETURNED: { l: 'Given back', c: 'border-ok/50 text-ok' }, CANCELLED: { l: 'Canceled', c: 'border-border text-muted' },
});
export const ASG_NEXT: Record<string, [string, string][]> = L({
  PLANNED: [['MOBILIZING', 'Start mobilizing'], ['ON_SITE', 'Arrived on site'], ['CANCELLED', 'Canceled']],
  MOBILIZING: [['ON_SITE', 'Arrived on site'], ['CANCELLED', 'Canceled']],
  ON_SITE: [['DEMOBILIZING', 'Start demobilizing'], ['RETURNED', 'Received back']],
  DEMOBILIZING: [['RETURNED', 'Arrived at yard']],
});
export const PRIORITY: Record<string, { l: string; c: string }> = L({
  LOW: { l: 'Low', c: 'border-border text-muted' }, NORMAL: { l: 'Normal', c: 'border-border text-ink' }, MED: { l: 'Medium', c: 'border-border text-ink' },
  HIGH: { l: 'High', c: 'border-warn/60 text-warn' }, URGENT: { l: 'Urgent', c: 'border-danger/60 text-danger' }, CRIT: { l: 'Critical', c: 'border-danger/60 text-danger' },
});
export const WO_KIND: Record<string, string> = L({ PM: 'Preventive maintenance', CM: 'Corrective', BREAKDOWN: 'Breakdown', INSPECTION: 'Inspection finding', MODIFICATION: 'Modification' });
export const WO_STATUS: Record<string, { l: string; c: string }> = L({
  REQUESTED: { l: 'Notified', c: 'border-warn/60 text-warn' }, OPEN: { l: 'Open', c: 'border-gold/50 text-gold' }, IN_PROGRESS: { l: 'Being worked on', c: 'border-accent/50 text-accent' },
  WAIT_PARTS: { l: 'Waiting for parts', c: 'border-danger/60 text-danger' }, DONE: { l: 'Work finished', c: 'border-ok/50 text-ok' }, CANCELLED: { l: 'Canceled', c: 'border-border text-muted' },
});
export const WO_OPEN = ['REQUESTED', 'OPEN', 'IN_PROGRESS', 'WAIT_PARTS'];
export const INSP_KIND: Record<string, string> = L({ DAILY: 'Daily pre-use', PERIODIC: 'Statutory periodic inspection', MOBILIZATION: 'Before mobilization', RETURN: 'Return / demobilization' });
/** The points of a check that did not pass, each with its note. Older records hold the point under `text`. */
export const failedPoints = (items: { ok?: boolean; item?: string; text?: string; note?: string }[] | null | undefined) =>
  (items ?? []).filter((x) => !x.ok).map((x) => `${x.item ?? x.text ?? '?'}${x.note ? ': ' + x.note : ''}`).join(' · ');
export const INSP_RESULT: Record<string, { l: string; c: string }> = L({ PASS: { l: 'Pass', c: 'border-ok/50 text-ok' }, PASS_NOTES: { l: 'Pass with notes', c: 'border-warn/60 text-warn' }, FAIL: { l: 'FAIL', c: 'border-danger/60 text-danger' } });
export const DOC_TYPE: Record<string, string> = L({
  PERIODIC: 'Periodic inspection report', INSURANCE: 'Insurance (third party / hull)', TRAFFIC: 'Traffic insurance', REGISTRATION: 'Registration certificate', VEH_INSPECTION: 'Vehicle roadworthiness test', EMISSION: 'Exhaust emission',
  CE: 'CE / declaration of conformity', LOAD_CHART: 'Load chart', MANUAL: 'User manual', CALIBRATION: 'Calibration certificate', WARRANTY: 'Warranty certificate', OPERATOR_CERT: 'Operator certificate', OTHER: 'Other',
});
export const DOC_STATE: Record<string, { l: string; c: string }> = L({
  VALID: { l: 'Valid', c: 'border-ok/50 text-ok' }, EXPIRING: { l: 'Expiring', c: 'border-warn/60 text-warn' }, EXPIRED: { l: 'Out of date', c: 'border-danger/60 text-danger' }, MISSING: { l: 'Not on file', c: 'border-danger/60 text-danger' },
});
export const CERT: Record<string, string> = L({ MYK: 'MYK vocational qualification / operator certificate', DRIVER: 'Driving licence (relevant class)', OTHER: 'Other' });
export const RENTAL_STATUS: Record<string, { l: string; c: string }> = L({
  PLANNED: { l: 'Booked', c: 'border-border text-muted' }, ON_HIRE: { l: 'On hire', c: 'border-gold/50 text-gold' }, OFF_HIRE_REQ: { l: 'Off-hire requested', c: 'border-warn/60 text-warn' },
  OFF_HIRED: { l: 'Off-hired', c: 'border-ok/50 text-ok' }, CANCELLED: { l: 'Canceled', c: 'border-border text-muted' },
});
export const TOOL_STATUS: Record<string, { l: string; c: string }> = L({ OUT: { l: 'In custody', c: 'border-gold/50 text-gold' }, RETURNED: { l: 'Given back', c: 'border-ok/50 text-ok' }, LOST: { l: 'Lost item', c: 'border-danger/60 text-danger' }, DAMAGED: { l: 'Damaged', c: 'border-warn/60 text-warn' } });

export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
export const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00Z').getTime() - new Date(a + 'T12:00:00Z').getTime()) / 86400000);
export const money = (v: number | string | null | undefined, cur = 'EUR') =>
  v === null || v === undefined || v === '' ? '—' : `${Number(v).toLocaleString(uiLocale(), { maximumFractionDigits: 0 })} ${cur === 'EUR' ? '€' : cur === 'USD' ? '$' : cur === 'TRY' ? '₺' : cur}`;
export const num = (v: number | string | null | undefined, d = 1) => (v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString(uiLocale(), { maximumFractionDigits: d }));
export const pct = (v: number | null | undefined) => (v === null || v === undefined || !isFinite(v) ? '—' : pctText(Math.round(v * 100)));
export const pill = (m: Record<string, { l: string; c: string }>, k?: string | null) => (k && m[k]) || { l: k ?? '—', c: 'border-border text-muted' };

/** Asset rate: the class rate when the equipment has no rate of its own. */
export function rates(a: any, c: any) {
  return {
    basis: (c?.charge_basis ?? 'HOUR') as string,
    hour: a?.rate_hour ?? c?.rate_hour ?? null, standby: a?.rate_standby_hour ?? c?.rate_standby_hour ?? null,
    day: a?.rate_day ?? c?.rate_day ?? null, month: a?.rate_month ?? c?.rate_month ?? null, currency: a?.currency ?? c?.currency ?? 'EUR',
  };
}
export const rateLabel = (r: { basis: string; hour: any; day: any; month: any; currency: string }) =>
  r.basis === 'HOUR' ? `${money(r.hour, r.currency)} / ${tx('h')}` : r.basis === 'DAY' ? `${money(r.day, r.currency)} / ${tx('day')}` : `${money(r.month, r.currency)} / ${tx('month')}`;

/**
 * Utilization = working hours ÷ (work days on site × shift hours).
 * Availability = 1 − breakdown hours ÷ (work days × shift hours).
 */
export function utilization(rows: { work_hours: any; standby_hours: any; breakdown_hours: any }[], shift: number) {
  const days = rows.length;
  if (!days) return { util: null as number | null, avail: null as number | null, work: 0, standby: 0, down: 0, days };
  const work = rows.reduce((s, r) => s + Number(r.work_hours ?? 0), 0);
  const standby = rows.reduce((s, r) => s + Number(r.standby_hours ?? 0), 0);
  const down = rows.reduce((s, r) => s + Number(r.breakdown_hours ?? 0), 0);
  const cap = days * (shift || 10);
  return { util: work / cap, avail: 1 - down / cap, work, standby, down, days };
}

export type PmDue = { plan: string; planId: string; next: number | string; left: number; unit: 'h' | 'd'; state: 'ok' | 'due' | 'over' };
/** PM based on meter (hours) or calendar: counted from the last completed PM work order. "Due" 25 hours / 7 days ahead. */
export function pmDue(asset: { hour_meter: any }, plans: any[], doneWos: any[]): PmDue[] {
  const out: PmDue[] = [];
  const meter = Number(asset.hour_meter ?? 0);
  for (const p of plans) {
    const last = doneWos.filter((w) => w.pm_plan_id === p.id).sort((a, b) => String(b.done_at).localeCompare(String(a.done_at)))[0];
    if (p.every_hours && asset.hour_meter !== null && asset.hour_meter !== undefined) {
      const base = last?.meter_at !== null && last?.meter_at !== undefined ? Number(last.meter_at) : Math.floor(meter / p.every_hours) * p.every_hours;
      const next = base + p.every_hours, left = Math.round(next - meter);
      out.push({ plan: p.name, planId: p.id, next, left, unit: 'h', state: left < 0 ? 'over' : left <= 25 ? 'due' : 'ok' });
    } else if (p.every_days) {
      const base = (last?.done_at ?? '').slice(0, 10) || addDays(today(), -Math.floor(p.every_days / 2));
      const next = addDays(base, p.every_days), left = daysBetween(today(), next);
      out.push({ plan: p.name, planId: p.id, next, left, unit: 'd', state: left < 0 ? 'over' : left <= 7 ? 'due' : 'ok' });
    }
  }
  return out;
}

/** Idle equipment: average working hours over the last N days below the threshold (if rented, suggest off-hire). */
export function isIdle(rows: { work_date: string; work_hours: any }[], days = 7, avg = 2) {
  const from = addDays(today(), -days);
  const r = rows.filter((x) => x.work_date >= from);
  if (r.length < 3) return false;
  return r.reduce((s, x) => s + Number(x.work_hours ?? 0), 0) / r.length < avg;
}

export const periodOf = (d: string) => d.slice(0, 7);
export const periodLabel = (p: string) => new Date(p + '-15T12:00:00Z').toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' });
