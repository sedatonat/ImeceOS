import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { GateVisit, Trip } from './logistics-pages';
import { addDays, type ProjectName } from './supply-chain';

const ist = (ts: string | null) => (ts ? new Date(ts).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }) : null);
// Trips without border points on their route: the country of departure tells whether they leave it.
const FROM: Record<string, string> = { 'İstanbul': 'TR', 'Mersin': 'TR', 'Gebze': 'TR', 'İzmir': 'TR', 'Hamburg': 'DE' };
const COUNTRY: Record<string, string> = { 'Türkiye': 'TR', 'Almanya': 'DE' };

export type TripData = { trips: Trip[]; projects: ProjectName[]; canChange: boolean };
/** Every trip with its cargo, carrier and documents. select('*') keeps the page working before migration 0117 adds slot_day. */
export async function loadTrips(supabase: SupabaseClient): Promise<TripData> {
  const [trips, cargo, legs, sites, vehicles, carriers, { data: org }] = await Promise.all([
    fetchAll(() => supabase.from('lg_trip').select('*'), 'code'),
    fetchAll(() => supabase.from('lg_consignment').select('id, trip_code, description, weight_kg')),
    fetchAll(() => supabase.from('lg_trip_leg').select('trip_code, seq').not('border_point', 'is', null).neq('border_point', 'FERRY'), 'trip_code'),
    supabase.from('lg_project').select('code, name, country'), supabase.from('lg_vehicle').select('id, carrier_code').limit(1000), supabase.from('lg_carrier').select('code, name').limit(1000),
    supabase.rpc('current_org'),
  ]);
  const { data: may } = await supabase.rpc('has_perm', { p_org: org, p_key: 'logistics.trips.change' });
  const load = new Map<string, { names: string[]; kg: number }>();
  for (const c of cargo.data) { const x = load.get(c.trip_code) ?? { names: [], kg: 0 }; if (c.description) x.names.push(c.description); x.kg += +(c.weight_kg ?? 0); load.set(c.trip_code, x); }
  const border = new Set(legs.data.map((l) => l.trip_code)), site = new Map((sites.data ?? []).map((s) => [s.code, s]));
  const carrierOf = new Map((vehicles.data ?? []).map((v) => [v.id, v.carrier_code])), carrierName = new Map((carriers.data ?? []).map((c) => [c.code, c.name]));
  const rows = trips.data.map((t): Trip => {
    const from = FROM[t.origin ?? ''], c = site.get(t.project_code)?.country ?? '', to = COUNTRY[c] ?? c, l = load.get(t.code);
    return {
      code: t.code, job: t.project_code, lane: t.corridor_name ?? `${t.origin ?? '?'} → ${t.destination ?? '?'}`, km: +(t.route_km ?? 0), done: +(t.km_done ?? 0), load: t.load_type ?? '', status: t.status, origin: t.origin ?? '', destination: t.destination ?? '', place: t.place ?? '',
      eta: ist(t.eta_system ?? t.eta_carrier ?? t.eta_contract), contractEta: ist(t.eta_contract), ros: t.ros, slot: t.slot_day ?? null, lastPing: ist(t.last_ping),
      freight: t.freight_eur === null ? null : +t.freight_eur, oog: !!t.oog, docs: Array.isArray(t.documents) ? t.documents : null, crosses: border.has(t.code) || (!!from && !!to && from !== to),
      cargo: [...new Set(l?.names ?? [])].join(', '), kg: l?.kg ?? 0, carrier: carrierName.get(carrierOf.get(t.vehicle_id)) ?? null,
    };
  });
  const used = new Set(rows.map((t) => t.job));
  return { trips: rows, projects: (sites.data ?? []).filter((s) => used.has(s.code)).map((s) => ({ job: s.code, name: s.name })).sort((a, b) => a.name.localeCompare(b.name, 'tr')), canChange: !!may };
}

export const GATE_DAYS = 90;
/** Deliveries of the last 90 days with a gate arrival time. */
export async function loadGate(supabase: SupabaseClient, today: string): Promise<{ visits: GateVisit[]; sites: { id: string; name: string; job: string | null }[] }> {
  const [docs, { data: wh }, { data: prj }] = await Promise.all([
    fetchAll(() => supabase.from('stock_docs').select('id, number, warehouse_id, gate_arrived_at, gate_entered_at, free_minutes').not('gate_arrived_at', 'is', null).gte('gate_arrived_at', `${addDays(today, -GATE_DAYS)}T00:00:00+03:00`)),
    supabase.from('warehouses').select('id, name, project_id'), supabase.from('projects').select('id, job_no, name'),
  ]);
  const p = new Map((prj ?? []).map((x) => [x.id, x])), now = Date.now();
  const visits = docs.data.map((d): GateVisit => {
    const a = Date.parse(d.gate_arrived_at), e = d.gate_entered_at ? Date.parse(d.gate_entered_at) : null;
    return { id: d.id, number: d.number, site: d.warehouse_id, day: ist(d.gate_arrived_at)!, hour: new Date(a + 3 * 3600e3).getUTCHours(), wait: Math.max(0, Math.round(((e ?? now) - a) / 60000)), free: d.free_minutes ?? 120, waiting: !e };
  });
  const used = new Set(visits.map((v) => v.site));
  return { visits, sites: (wh ?? []).filter((w) => used.has(w.id)).map((w) => ({ id: w.id, name: p.get(w.project_id)?.name ?? w.name, job: p.get(w.project_id)?.job_no ?? null })) };
}
