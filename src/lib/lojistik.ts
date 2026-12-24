// K34 · Logistics vehicle tracking: data types, loader and shared calculations (server + client).
import type { SupabaseClient } from '@supabase/supabase-js';
import { L } from './tx';

export type LgPoint = { n: string; lat: number; lng: number; border: string | null };
export type LgCons = {
  owner: 'OWN' | 'THIRD_PARTY'; shipment?: string; package?: string; po?: string; po_line?: number; mr?: string; rfq?: string; supplier?: string;
  item?: string; desc: string; qty?: number; uom?: string; weight_kg: number; volume_m3: number; wps?: string;
  third_party?: string; pickup?: string; drop?: string;
  hu?: { mark: string; l_m: number; w_m: number; h_m: number; weight_kg: number; cog: string } | null;
};
export type LgTrip = {
  code: string; project: string; corridor_name: string; route_km: number; km_done: number;
  vehicle: { id: string; plate: string; type: 'TRUCK' | 'TIR' | 'TRAILER'; model: string; year: number; carrier: string; carrier_code: string; owner: string; gps: string | null };
  trailer: { plate: string; type: string; model: string; length_m: number; width_m: number; axles: number; payload_t: number } | null;
  driver: { name: string; phone: string; licence: string; src_licence: string; languages: string; experience_y: number };
  co_driver: string | null; load_type: 'FTL' | 'OOG' | 'LTL'; status: string; origin: string; destination: string;
  lat: number; lng: number; place: string; next_point: string; last_ping: string; last_src: string;
  departed: string; eta_contract: string; eta_carrier: string; eta_system: string; ros: string; risk: boolean;
  consignments: LgCons[]; transport_po: any; contract: string; freight_eur: number; oog: any; documents: string[];
  route: LgPoint[]; events: { ts: string; lat: number; lng: number; place: string; src: string; speed: number }[];
  reports: { ts: string; kind: string; text: string }[];
  tasks: { key: string; title: string; assignee: string; role: string; status: string; due: string; priority: string }[];
  notes: { ts: string; author: string; text: string }[];
  trackers: LgTracker[]; eventCount: number;
};
export type LgTracker = { code: string; kind: 'TELEMATICS' | 'GPS_TRACKER' | 'PHONE' | 'AIRTAG'; label: string; serial: string; provider: string; vehicle_id: string | null; trip_code: string | null; cargo_ref: string | null; poll_minutes: number; last_fetch: string; active: boolean; note: string | null };
export type LgEvent = { ts: string; lat: number; lng: number; place: string; src: string; speed: number | null; type: string | null; tracker: string | null; acc: number | null };
export type LgData = {
  now: string; projects: { code: string; name: string; country: string; city: string; lat: number; lng: number }[];
  carriers: { code: string; name: string; country: string; owner_name: string; phone: string; rating: number }[];
  contracts: any[]; chain: Record<string, any>; trips: LgTrip[];
};

export const WPS_NAME: Record<string, string> = L({
  '03.02': 'Reinforced concrete', '05.01': 'Steel structure', '08.03': 'Piping', '09.01': 'Static mechanical equipment', '09.02': 'Rotating equipment', '10.02': 'Power distribution',
  '10.04': 'Cable and tray', '11.01': 'Instrumentation', '12.01': 'Insulation', '14.01': 'Temporary facilities and camp', '02.03': 'Road pavement', '06.01': 'Precast elements',
});

const ts = (s: string | null) => (s ? s.replace(' ', 'T').slice(0, 16) : '');

async function all(sb: SupabaseClient | any, table: string, select = '*', order?: string) {
  const out: any[] = [];
  const prepared = typeof sb?.range === 'function' && !sb.from;
  for (let from = 0; ; from += 1000) {
    let q = (prepared ? sb : sb.from(table).select(select)).range(from, from + 999);
    if (order) q = q.order(order);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Collects all logistics data in one pass. Returns null if the tables do not exist (migration not run yet). With `open`, unloaded trips and everything that hangs on them stay out: the map shows what is on the move. */
export async function loadLojistik(sb: SupabaseClient, { open = false } = {}): Promise<LgData | null> {
  const probe = await sb.from('lg_trip').select('code', { head: true, count: 'exact' });
  if (probe.error) return null;
  const trips = await all(open ? sb.from('lg_trip').select('*').neq('status', 'UNLOADED') : sb.from('lg_trip').select('*'), 'lg_trip', '*', 'code');
  const codes = trips.map((t) => t.code as string), parts = Array.from({ length: Math.ceil(codes.length / 100) }, (_, i) => codes.slice(i * 100, i * 100 + 100));
  const of = async (table: string, order?: string) => (open ? (await Promise.all(parts.map((c) => all(sb.from(table).select('*').in('trip_code', c), table, '*', order)))).flat() : all(sb, table, '*', order));
  const [projects, carriers, contracts, vehicles, trailers, drivers, legs, cons, hus, trk, reps, tasks, notes, chain] = await Promise.all([
    all(sb, 'lg_project'), all(sb, 'lg_carrier'), all(sb, 'lg_transport_contract'), all(sb, 'lg_vehicle'), all(sb, 'lg_trailer'), all(sb, 'lg_driver'),
    of('lg_trip_leg', 'seq'), of('lg_consignment', 'id'), of('lg_handling_unit'), trackersOrEmpty(sb),
    of('lg_driver_report', 'ts'), of('lg_trip_task', 'key'), of('lg_trip_note', 'ts'), all(sb, 'lg_demo_chain'),
  ]);
  const by = <T,>(arr: any[], k: string) => { const m: Record<string, T[]> = {}; arr.forEach((x) => (m[x[k]] ??= []).push(x)); return m; };
  const V = Object.fromEntries(vehicles.map((v) => [v.id, v])), TR = Object.fromEntries(trailers.map((v) => [v.id, v])), DR = Object.fromEntries(drivers.map((v) => [v.id, v]));
  const CR = Object.fromEntries(carriers.map((c) => [c.code, c]));
  const L = by<any>(legs, 'trip_code'), C = by<any>(cons, 'trip_code'), H = by<any>(hus, 'trip_code'), TK = by<any>(trk, 'trip_code'), R = by<any>(reps, 'trip_code'), K = by<any>(tasks, 'trip_code'), N = by<any>(notes, 'trip_code');
  const toLocal = toLocalIst;
  const out: LgTrip[] = trips.map((t) => {
    const v = V[t.vehicle_id], tr = t.trailer_id ? TR[t.trailer_id] : null, d = DR[t.driver_id], cr = CR[v?.carrier_code];
    const hu = (H[t.code] ?? [])[0];
    return {
      code: t.code, project: t.project_code, corridor_name: t.corridor_name, route_km: +t.route_km, km_done: +t.km_done,
      vehicle: { id: v.id, plate: v.plate, type: v.type, model: v.model, year: v.year, carrier: cr?.name ?? v.carrier_code, carrier_code: v.carrier_code, owner: cr?.owner_name ?? '', gps: v.gps_device_id },
      trailer: tr ? { plate: tr.plate, type: tr.type, model: tr.model, length_m: +tr.length_m, width_m: +tr.width_m, axles: tr.axles, payload_t: +tr.payload_t } : null,
      driver: { name: d.name, phone: d.phone, licence: d.licence, src_licence: d.src_licence, languages: d.languages, experience_y: d.experience_y },
      co_driver: t.co_driver, load_type: t.load_type, status: t.status, origin: t.origin, destination: t.destination, lat: +t.lat, lng: +t.lng, place: t.place, next_point: t.next_point,
      last_ping: toLocal(t.last_ping), last_src: t.last_src, departed: toLocal(t.departed_at), eta_contract: toLocal(t.eta_contract), eta_carrier: toLocal(t.eta_carrier), eta_system: toLocal(t.eta_system),
      ros: t.ros, risk: !!t.ros_risk, transport_po: t.transport_po, contract: t.contract_code, freight_eur: +t.freight_eur, oog: t.oog, documents: t.documents ?? [],
      consignments: (C[t.code] ?? []).map((c: any) => ({
        owner: c.owner, shipment: c.shipment_code, package: c.package_code, po: c.po_code, po_line: c.po_line_no, mr: c.mr_code, rfq: c.rfq_code, supplier: c.supplier, item: c.item_code,
        desc: c.description, qty: c.qty == null ? undefined : +c.qty, uom: c.uom, weight_kg: +c.weight_kg, volume_m3: +c.volume_m3, wps: c.wps_code, third_party: c.third_party_name, pickup: c.pickup, drop: c.drop_point,
        hu: c.owner === 'OWN' && hu && t.load_type === 'OOG' ? { mark: hu.mark_no, l_m: +hu.l_m, w_m: +hu.w_m, h_m: +hu.h_m, weight_kg: +hu.weight_kg, cog: hu.cog_note } : null,
      })),
      route: (L[t.code] ?? []).map((l: any) => ({ n: l.name, lat: +l.lat, lng: +l.lng, border: l.border_point })),
      events: [], eventCount: 0, trackers: (TK[t.code] ?? []).map((k: any) => mapTracker(k)),
      reports: (R[t.code] ?? []).map((r: any) => ({ ts: toLocal(r.ts), kind: r.kind, text: r.text })),
      tasks: (K[t.code] ?? []).map((k: any) => ({ key: k.key, title: k.title, assignee: k.assignee, role: k.role, status: k.status, due: k.due, priority: k.priority })),
      notes: (N[t.code] ?? []).map((n: any) => ({ ts: toLocal(n.ts), author: n.author, text: n.text })),
    };
  });
  return {
    now: toLocal(new Date().toISOString()),
    projects: projects.map((p) => ({ code: p.code, name: p.name, country: p.country, city: p.city, lat: +p.lat, lng: +p.lng })),
    carriers: carriers.map((c) => ({ code: c.code, name: c.name, country: c.country, owner_name: c.owner_name, phone: c.phone, rating: +c.rating })),
    contracts, chain: Object.fromEntries(chain.map((c) => [c.code, c.body])), trips: out,
  };
}
void ts;

export const toLocalIst = (s: string | null) => { if (!s) return ''; const d = new Date(s); const p = (n: number) => String(n).padStart(2, '0'); const t = new Date(d.getTime() + 3 * 3600000); return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}T${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`; };
export const mapTracker = (k: any): LgTracker => ({ code: k.code, kind: k.kind, label: k.label, serial: k.serial, provider: k.provider, vehicle_id: k.vehicle_id, trip_code: k.trip_code, cargo_ref: k.cargo_ref, poll_minutes: k.poll_minutes, last_fetch: toLocalIst(k.last_fetch), active: k.active, note: k.note });
async function trackersOrEmpty(sb: SupabaseClient) { const r = await sb.from('lg_tracker').select('*').limit(5000); return r.error ? [] : (r.data ?? []); }

/** All position records of a trip (all devices), ordered by time. */
export async function loadHistory(sb: SupabaseClient, trip: string): Promise<LgEvent[]> {
  const rows = await all(sb.from('lg_position_event').select('ts,lat,lng,place,source,speed_kmh,event_type,tracker_code,accuracy_m').eq('trip_code', trip) as any, '', 'ts');
  return rows.map((e: any) => ({ ts: toLocalIst(e.ts), lat: +e.lat, lng: +e.lng, place: e.place, src: e.source, speed: e.speed_kmh == null ? null : +e.speed_kmh, type: e.event_type, tracker: e.tracker_code, acc: e.accuracy_m == null ? null : +e.accuracy_m }));
}
