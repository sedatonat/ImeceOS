// Reads the accounts of material given to subcontractors (0167).
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Handed } from './handed';

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v)), z = (v: unknown) => Number(v ?? 0);
export async function loadHanded(s: SupabaseClient): Promise<Handed[]> {
  const { data } = await s.rpc('wh_handed_list');
  return ((data ?? []) as any[]).map((r) => ({ ...r, per_unit: z(r.per_unit), waste_pct: z(r.waste_pct), price: n(r.price), given: z(r.given), back: z(r.back), paid_price: n(r.paid_price), work_qty: z(r.work_qty), left_qty: z(r.left_qty), scrap_qty: z(r.scrap_qty), need_qty: z(r.need_qty), gap_qty: z(r.gap_qty), count_given: z(r.count_given), count_back: z(r.count_back), since: z(r.since) }) as Handed).sort((a, b) => a.vendor.localeCompare(b.vendor, 'tr') || a.name.localeCompare(b.name, 'tr') || a.id.localeCompare(b.id));
}
export type HandedCount = { id: string; on_day: string; work_qty: number; left_qty: number; scrap_qty: number; given_qty: number; back_qty: number; need_qty: number; gap_qty: number; with_whom: string | null; decided: 'accepted' | 'charged' | null; why: string | null; decided_by: string | null; decided_on: string | null; claim_id: string | null; created_by: string | null };
export async function loadCounts(s: SupabaseClient, id: string): Promise<HandedCount[]> {
  const { data } = await s.from('wh_handed_counts').select('*').eq('handed_id', id).order('on_day', { ascending: false }).limit(60);
  return ((data ?? []) as any[]).map((c) => ({ ...c, work_qty: z(c.work_qty), left_qty: z(c.left_qty), scrap_qty: z(c.scrap_qty), given_qty: z(c.given_qty), back_qty: z(c.back_qty), need_qty: z(c.need_qty), gap_qty: z(c.gap_qty) }));
}
export type Slip = { doc_id: string; number: string; on_day: string; back: boolean; item: string; qty: number };
export async function loadSlips(s: SupabaseClient, id: string): Promise<Slip[]> {
  const { data } = await s.rpc('wh_handed_slips', { p_id: id });
  return ((data ?? []) as any[]).map((r) => ({ ...r, qty: z(r.qty) }));
}
export type Loose = { doc_id: string; number: string; on_day: string; project_id: string; item: string; unit: string; qty: number; taken_by: string | null; po_id: string; po: string; vendor: string };
export async function loadLoose(s: SupabaseClient): Promise<Loose[]> {
  const { data } = await s.rpc('wh_handed_loose');
  return ((data ?? []) as any[]).map((r) => ({ ...r, qty: z(r.qty) }));
}
/** The subcontracts a slip can be written for: approved, with the project in front. */
export type Sub = { id: string; number: string; title: string; vendor: string; project_id: string; job: string; currency: string };
export async function loadSubs(s: SupabaseClient): Promise<Sub[]> {
  const { data } = await s.from('po').select('id, number, title, project_id, currency, vendors(name), projects(job_no)').eq('po_type', 'SC').eq('status', 'approved').order('number').limit(500);
  return ((data ?? []) as any[]).map((p) => ({ id: p.id, number: p.number, title: p.title, vendor: p.vendors?.name ?? '—', project_id: p.project_id, job: p.projects?.job_no ?? '', currency: p.currency }));
}
