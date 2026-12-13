// View roles for site logs: picks the "number, title, type, date, place, company" roles out of each log's fields.
// This way 20 logs share one template but each is drawn with its own meaningful columns.
import type { Reg, RF } from './registers';

const TITLE = ['title', 'activity', 'name', 'package', 'element', 'material', 'item', 'crew', 'cargo', 'shipment_ref', 'observation', 'description', 'items'];
const TYPE = ['event_type', 'permit_type', 'eq_type', 'category', 'waste_type', 'trade', 'doc_type', 'issuer', 'direction', 'area', 'vehicle_type', 'result', 'element', 'discipline'];
const PLACE = ['location', 'zone', 'origin', 'gate', 'container'];
const PARTY = ['vendor_id', 'buyer_id', 'carrier_id'];
const PERSON = ['owner', 'receiver', 'inspector', 'driver_name', 'raised_by', 'client_rep', 'checked_by'];
export const CLOSED = ['closed', 'void', 'cancelled', 'done', 'demob', 'returned', 'published', 'unloaded', 'poured', 'invoiced', 'signed', 'archived'];

export type Roles = { num?: RF; title?: RF; type?: RF; sev?: RF; date?: RF; place?: RF; party?: RF; person?: RF; qty?: RF; extra: RF[] };

export function roles(r: Reg, vis: RF[]): Roles {
  const by = (keys: string[], pred: (f: RF) => boolean = () => true) => keys.map((k) => vis.find((f) => f.key === k && pred(f))).find(Boolean);
  const num = by(['number', 'code']);
  const type = by(TYPE, (f) => !!f.options);
  const title = by(TITLE, (f) => f !== type && !f.options && !f.ref);
  const sev = by(['severity'], (f) => !!f.options);
  const dateOrder = vis.find((f) => f.key === r.order && (f.type === 'date' || f.type === 'datetime'));
  const date = dateOrder ?? vis.find((f) => f.list && (f.type === 'date' || f.type === 'datetime')) ?? vis.find((f) => f.type === 'date' || f.type === 'datetime');
  const place = by(PLACE, (f) => !f.options);
  const party = by(PARTY);
  const person = by(PERSON);
  const qty = by(['qty_delivered', 'net_kg', 'qty', 'lost_days', 'headcount']);
  const used = new Set([num, type, title, sev, date, place, party, person, vis.find((f) => f.key === 'project_id')].filter(Boolean).map((f) => f!.key));
  const extra = vis.filter((f) => f.list && !used.has(f.key)).slice(0, 3);
  return { num, title, type, sev, date, place, party, person, qty, extra };
}

/** Whether a record counts as closed/finished (last steps of the status flow). */
export function isClosed(r: Reg, x: any) {
  if (!r.status) return false;
  const v = x[r.status.key];
  if ((r.done ?? []).includes(v)) return true;
  if (CLOSED.includes(v)) return true;
  const flow = r.status.flow.map(([k]) => k).filter((k) => !['void', 'cancelled', 'disputed', 'suspended'].includes(k));
  return flow.length > 1 && v === flow[flow.length - 1];
}

/** ISO week start (Monday) — for counting the last N weeks. */
export function weekBuckets(dates: (string | null | undefined)[], n = 12): number[] {
  const now = new Date();
  const mon = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7)));
  const out = new Array(n).fill(0);
  for (const d of dates) {
    if (!d) continue;
    const t = new Date(String(d).slice(0, 10) + 'T00:00:00Z').getTime();
    const diff = mon.getTime() - t;
    const idx = diff <= 0 ? n - 1 : n - 1 - Math.ceil(diff / (7 * 864e5));
    if (idx >= 0 && idx < n) out[idx]++;
  }
  return out;
}
