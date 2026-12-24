import type { SupabaseClient } from '@supabase/supabase-js';
import { addMonths, type Bill, type Camp, type Charge, type Fill, type Firm, type FirmMonth, type MealMonth, type MealRow, type Price, type Ride, type Room, type Route, type RouteCost, type Sleeper } from './camp';
import { addDays } from './claims';
import { loadProjects } from './design-server';
import { fetchAll } from './fetch-all';

const all = async <T>(q: () => any, key = 'id'): Promise<T[]> => { const { data, error } = await fetchAll<T>(q, key); if (error) throw new Error(error.message); return data; };

/** The camps with their projects; `of` finds the one in the address bar, or the only one there is. */
export async function loadCamps(s: SupabaseClient) {
  const [list, projects] = await Promise.all([all<Camp>(() => s.from('cp_camps').select('id, project_id, name, place, currency, caterer_id, pay_by, manager_id, is_active')), loadProjects(s)]);
  list.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const live = list.filter((c) => c.is_active);
  return { list, live, projects, of: (id?: string | null) => list.find((c) => c.id === id) ?? (live.length === 1 ? live[0] : null), job: (c: Camp) => { const p = projects.of(c.project_id); return p ? `${p.job_no} · ${p.name}` : '—'; } };
}
export type Camps = Awaited<ReturnType<typeof loadCamps>>;
export async function loadFill(s: SupabaseClient): Promise<Fill[]> {
  const { data, error } = await s.rpc('cp_fill');
  if (error) throw new Error(error.message);
  return (data ?? []) as Fill[];
}
export const loadRooms = (s: SupabaseClient, camp: string) => all<Room>(() => s.from('cp_rooms').select('id, camp_id, block, floor, code, beds, kind, closed').eq('camp_id', camp));
export const loadSleepers = (s: SupabaseClient, camp?: string, check = false) => all<Sleeper>(() => s.rpc('cp_people', { p_camp: camp ?? null, p_check: check }));
export const loadFirms = (s: SupabaseClient, camp?: string) => all<Firm>(() => { const q = s.from('cp_firms').select('camp_id, vendor_id, beds, pays_beds, pays_empty, pays_meals').order('camp_id'); return camp ? q.eq('camp_id', camp) : q; }, 'vendor_id');
/** Empty for people who may not see amounts. */
export const loadPrices = (s: SupabaseClient, camp?: string) => all<Price>(() => { const q = s.from('cp_prices').select('camp_id, item, cost, charge').order('camp_id'); return camp ? q.eq('camp_id', camp) : q; }, 'item');
export const loadMeals = (s: SupabaseClient, camp: string, from: string, to: string) => all<MealRow & { id: string }>(() => s.from('cp_meals').select('id, day, meal, vendor_id, ordered, eaten').eq('camp_id', camp).gte('day', from).lte('day', to));
export async function loadMealMonths(s: SupabaseClient, from: string): Promise<MealMonth[]> {
  const { data, error } = await s.rpc('cp_meal_months', { p_from: from });
  if (error) throw new Error(error.message);
  return (data ?? []) as MealMonth[];
}
export const loadBills = (s: SupabaseClient, from: string) => all<Bill>(() => s.from('cp_bills').select('camp_id, month, invoice_no, breakfast, lunch, dinner, night, note').gte('month', from).order('camp_id'), 'month');
/** How many people of each firm sleep in the camp that night; `null` is our own people. */
export async function loadSleeping(s: SupabaseClient, camp: string, day: string): Promise<Map<string | null, number>> {
  const { data } = await s.rpc('cp_expected', { p_camp: camp, p_day: day });
  return new Map(((data ?? []) as { vendor_id: string | null; people: number }[]).map((r) => [r.vendor_id, r.people]));
}
export async function loadFirmMonth(s: SupabaseClient, camp: string, month: string): Promise<FirmMonth[]> {
  const { data, error } = await s.rpc('cp_month', { p_camp: camp, p_month: month });
  if (error) throw new Error(error.message);
  return ((data ?? []) as FirmMonth[]).map((r) => ({ ...r, amount: Number(r.amount) }));
}
export const loadCharges = (s: SupabaseClient, from: string) => all<Charge>(() => s.from('cp_charges').select('id, camp_id, vendor_id, month, nights, empty_nights, breakfast, lunch, dinner, night, amount, currency, claim_id, created_at').gte('month', from));
export const loadRoutes = (s: SupabaseClient) => all<Route>(() => s.from('cp_routes').select('id, project_id, name, from_place, to_place, leaves_at, back_at, seats, plate, vendor_id, is_active'));
export const loadRouteCosts = (s: SupabaseClient) => all<RouteCost>(() => s.from('cp_route_costs').select('route_id, day_price, currency'), 'route_id');
export const loadRides = (s: SupabaseClient, today: string, days = 21) => all<Ride>(() => s.from('cp_rides').select('route_id, day, riders').gte('day', addDays(today, -days)).order('route_id'), 'day');
export type Stay = { id: string; person: string; arrived_on: string; left_on: string | null };
/** Everybody of a firm who slept in the camp in a month, also those who have gone home since. */
export const loadStays = (s: SupabaseClient, camp: string, vendor: string, month: string) => all<Stay>(() => s.from('cp_stays').select('id, person, arrived_on, left_on').eq('camp_id', camp).eq('vendor_id', vendor).lt('arrived_on', addMonths(month, 1)).or(`left_on.is.null,left_on.gt.${month}`));
