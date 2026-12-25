// Reads the man-days (0168).
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { ManDay, ManMonth } from './man-days';

export type Claim = { man_days: number; ref: string | null; agreed: number | null; why: string | null; agreed_by: string | null; agreed_at: string | null };
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function loadManMonths(s: SupabaseClient, from: string, project?: string | null): Promise<ManMonth[]> {
  const { data, error } = await fetchAll(() => s.rpc('st_man_months', { p_from: `${from}-01`, p_project: project ?? null }), null);
  if (error) throw new Error(error.message);
  return ((data ?? []) as any[]).map((m) => ({ ...m, claim: num(m.claim), agreed: num(m.agreed) }));
}
export async function loadManDays(s: SupabaseClient, project: string, from: string, to: string): Promise<ManDay[]> {
  const { data, error } = await fetchAll(() => s.rpc('st_man_days', { p_project: project, p_from: from, p_to: to }), null);
  if (error) throw new Error(error.message);
  return ((data ?? []) as ManDay[]).sort((a, b) => a.day.localeCompare(b.day));
}
export async function loadClaim(s: SupabaseClient, project: string, vendor: string, month: string): Promise<Claim | null> {
  const { data } = await s.from('st_man_claims').select('man_days, ref, agreed, why, agreed_by, agreed_at').eq('project_id', project).eq('vendor_id', vendor).eq('month', month).maybeSingle();
  return data ? { ...data, man_days: Number(data.man_days), agreed: num(data.agreed) } : null;
}
