import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireActive } from './session';
import { todayIst } from './day';
import { daysBetween, stagesOf, supplyLines, type ProjectName, type RawLine, type RawSupply, type Station, type SupplyCell, type SupplyLine } from './supply-chain';

const MISSING = new Set(['PGRST202', '42883']);
export type SupplyData = { ready: boolean; today: string; avgLead: number; lines: SupplyLine[]; projects: ProjectName[] };

/** Lines at the named stations with project names. ready = false until migration 0192 is installed. Ask only for the stations a page shows: the whole chain is 12 MB. */
export const loadSupply = (stations: Station[], job?: string) => lines(stations.flatMap(stagesOf).join(), job ?? '');
const lines = cache(async (stages: string, job: string): Promise<SupplyData> => {
  const { supabase } = await requireActive();
  const today = todayIst();
  const [{ data, error }, { data: prj }] = await Promise.all([supabase.rpc('supply_lines_of', { p_stages: stages.split(','), p_job: job || null }), supabase.from('projects').select('job_no, name').order('job_no')]);
  if (error && !MISSING.has(error.code)) throw new Error(error.message);
  const raw: RawSupply = data ?? { lead: null, to_po: null, lines: [] };
  const lines = supplyLines(raw, today), used = new Set(lines.map((l) => l.job));
  return { ready: !error, today, avgLead: raw.lead ?? 35, lines, projects: (prj ?? []).filter((p) => used.has(p.job_no)).map((p) => ({ job: p.job_no, name: p.name })) };
});

export type SupplyOverview = { ready: boolean; today: string; projects: ProjectName[]; cells: SupplyCell[]; vendors: Record<string, { n: number; late: number }>; worst: SupplyLine[]; lines: SupplyLine[] };

/** The chain in sums, plus the `top` most urgent lines of every project at every station. */
export const loadOverview = cache(async (top = 0): Promise<SupplyOverview> => {
  const { supabase } = await requireActive();
  const today = todayIst();
  const [{ data, error }, { data: prj }] = await Promise.all([supabase.rpc('supply_overview', { p_top: top }), supabase.from('projects').select('job_no, name').order('job_no')]);
  if (error && !MISSING.has(error.code)) throw new Error(error.message);
  const d = (data ?? { lead: null, to_po: null, cells: [], vendors: {}, worst: [], lines: [] }) as { lead: number | null; to_po: number | null; cells: SupplyCell[]; vendors: SupplyOverview['vendors']; worst: RawLine[]; lines: RawLine[] };
  const full = (lines: RawLine[]) => supplyLines({ lead: d.lead, to_po: d.to_po, lines }, today), used = new Set(d.cells.map((c) => c.job));
  return { ready: !error, today, cells: d.cells, vendors: d.vendors, worst: full(d.worst), lines: full(d.lines), projects: (prj ?? []).filter((p) => used.has(p.job_no)).map((p) => ({ job: p.job_no, name: p.name })) };
});

export type OpenTrip = {
  code: string; job: string; status: string; origin: string; destination: string; place: string; lat: number; lng: number;
  /** estimated arrival; never earlier than today for a vehicle that has not arrived */
  eta: string; etaPassed: boolean; ros: string | null; margin: number | null; arrived: boolean; lastPing: string | null;
};
export type Site = { code: string; name: string; city: string; lat: number; lng: number };
const ist = (ts: string) => new Date(ts).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

/** Vehicles on the road or at the gate, at their last reported position. */
export async function loadOpenTrips(supabase: SupabaseClient, today: string): Promise<{ trips: OpenTrip[]; sites: Site[] }> {
  const [{ data, error }, { data: sites }] = await Promise.all([
    supabase.from('lg_trip').select('code, project_code, status, origin, destination, place, lat, lng, eta_system, eta_carrier, eta_contract, ros, last_ping').neq('status', 'UNLOADED').order('eta_system').limit(1000),
    supabase.from('lg_project').select('code, name, city, lat, lng'),
  ]);
  if (error) return { trips: [], sites: [] };
  const trips = (data ?? []).map((t): OpenTrip => {
    const ts = t.eta_system ?? t.eta_carrier ?? t.eta_contract;
    const said = ts ? ist(ts) : today, arrived = t.status === 'ARRIVED', etaPassed = !arrived && said < today;
    const eta = etaPassed ? today : said;
    return { code: t.code, job: t.project_code, status: t.status, origin: t.origin ?? '', destination: t.destination ?? '', place: t.place ?? '', lat: +t.lat, lng: +t.lng, eta, etaPassed, ros: t.ros, margin: t.ros ? daysBetween(eta, t.ros) : null, arrived, lastPing: t.last_ping ? ist(t.last_ping) : null };
  });
  return { trips, sites: (sites ?? []).map((s) => ({ code: s.code, name: s.name, city: s.city ?? '', lat: +s.lat, lng: +s.lng })) };
}
