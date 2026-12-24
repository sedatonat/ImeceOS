import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Declaration, FirmMonth, LabourRow, LabourSite, Ratio, UnitCost } from './labour';

const nums = <T,>(r: any, keys: string[]): T => { for (const k of keys) if (r[k] !== null && r[k] !== undefined) r[k] = Number(r[k]); return r; };
const list = async <T,>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, ...keys: string[]) => { const { data, error } = await q; if (error) throw error; return ((data ?? []) as any[]).map((r) => nums<T>(r, keys)); };

export const loadLabour = (s: SupabaseClient) => list<LabourRow>(s.rpc('pr_labour_state'), 'contract', 'billed', 'progress', 'base_total', 'base_now', 'unit_cost', 'need_total', 'need_now', 'own', 'firms', 'months', 'premium_rate');
export const loadLabourSites = (s: SupabaseClient) => list<LabourSite>(s.from('pr_sites').select('project_id, file_no, kind, ratio_code, ratio, area_m2, class, started_on, finished_on, cleared_on, note').limit(1000), 'ratio', 'area_m2');
export const loadRatios = (s: SupabaseClient) => list<Ratio>(s.from('pr_labour_ratios').select('code, name, name_en, ratio, sort').order('sort').limit(300), 'ratio');
export const loadUnitCosts = (s: SupabaseClient) => list<UnitCost>(s.from('pr_unit_costs').select('year, class, amount').order('year').order('class').limit(1000), 'amount');
const COLS = 'id, project_id, vendor_id, period, people, days, base, premium, paid_on, note, created_at';
export async function loadDeclarations(s: SupabaseClient, f: { from?: string; project?: string }): Promise<Declaration[]> {
  const { data, error } = await fetchAll(() => { let q = s.from('pr_declarations').select(COLS); if (f.from) q = q.gte('period', f.from); if (f.project) q = q.eq('project_id', f.project); return q; });
  if (error) throw error;
  return data.map((r) => nums<Declaration>(r, ['base', 'premium']));
}
export const loadFirmMonths = (s: SupabaseClient, from: string) => list<FirmMonth>(s.rpc('pr_firm_months', { p_from: from }).limit(1000), 'days', 'people', 'man_days');
export async function loadDeclareDay(s: SupabaseClient): Promise<{ day: number; share: number }> {
  const { data } = await s.from('pr_settings').select('declare_day, labour_share').maybeSingle();
  return { day: Number(data?.declare_day ?? 26), share: Number(data?.labour_share ?? 75) };
}
