// Reads pours, their limits and what a cubic metre costs on each site (0167).
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Pour } from './concrete-loss';
import { fetchAll } from './fetch-all';

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
export async function loadPours(s: SupabaseClient, from: string, to: string): Promise<Pour[]> {
  const { data } = await fetchAll(() => s.from('concrete_orders').select('id, project_id, number, pour_date, element, location, grade, crew, vendor_id, truck_count, ticket_nos, po_ref, status, qty_ordered, qty_delivered, qty_invoiced, drawing_m3, left_m3, gap_why, gap_note').gte('pour_date', from).lte('pour_date', to).neq('status', 'cancelled'));
  return data.map((r: any) => ({ id: r.id, project_id: r.project_id, number: r.number, pour_date: r.pour_date, element: r.element, location: r.location, grade: r.grade, crew: r.crew, vendor_id: r.vendor_id, truck_count: r.truck_count, ticket_nos: r.ticket_nos, po_ref: r.po_ref, status: r.status, ordered: Number(r.qty_ordered), came: n(r.qty_delivered), invoiced: Number(r.qty_invoiced) > 0 ? Number(r.qty_invoiced) : null, drawing: n(r.drawing_m3), left: Number(r.left_m3 ?? 0), why: r.gap_why, note: r.gap_note }) as Pour)
    .sort((a, b) => b.pour_date.localeCompare(a.pour_date) || a.number.localeCompare(b.number));
}
export async function loadPourLimits(s: SupabaseClient): Promise<Map<string, number>> {
  const { data } = await s.from('st_pour_limits').select('element, pct');
  return new Map((data ?? []).map((r: any) => [r.element, Number(r.pct)]));
}
/** The average price of a cubic metre of concrete on the orders of each site, whatever language the order is written in. */
export async function loadConcretePrices(s: SupabaseClient, projects: string[]): Promise<Map<string, { price: number; cur: string }>> {
  const out = new Map<string, { price: number; cur: string }>();
  await Promise.all(projects.map(async (id) => {
    const { data } = await s.rpc('td_bought', { p_project: id, p_words: ['hazır beton', 'ready mix', 'transportbeton', 'бетон'], p_units: ['m3', 'm3', 'm3', 'm3'] });
    const best = ((data ?? []) as any[]).filter((r) => Number(r.unit_price) > 0).sort((a, b) => Number(b.qty) - Number(a.qty))[0];
    if (best) out.set(id, { price: Number(best.unit_price), cur: best.currency });
  }));
  return out;
}
