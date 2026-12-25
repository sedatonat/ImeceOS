// Reads the severance burden (0168).
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { BurdenPerson, BurdenSite } from './severance';

const nums = <T,>(rows: unknown, ...keys: string[]) => ((rows ?? []) as any[]).map((r) => { for (const k of keys) r[k] = r[k] === null ? null : Number(r[k]); return r as T; });
export async function loadBurden(s: SupabaseClient, day: string): Promise<BurdenSite[]> { const { data, error } = await s.rpc('pr_burden_sites', { p_day: day }); if (error) throw new Error(error.message); return nums<BurdenSite>(data, 'severance', 'coming', 'notice', 'leave_days', 'leave_pay', 'at_end', 'booked'); }
export async function loadBurdenPeople(s: SupabaseClient, project: string | null, day: string): Promise<BurdenPerson[]> {
  const { data, error } = await fetchAll(() => s.rpc('pr_burden_people', { p_project: project, p_day: day }), null);
  if (error) throw new Error(error.message);
  return nums<BurdenPerson>(data, 'gross', 'severance', 'coming', 'notice', 'leave_days', 'leave_pay');
}
/** A draft voucher on the provision account: a new one cannot be written before it is posted or deleted. */
export async function loadDraft(s: SupabaseClient): Promise<{ id: string; number: string; entry_date: string } | null> {
  const { data } = await s.from('acc_journals').select('id, number, entry_date, acc_journal_lines!inner(acc_accounts!inner(code))').eq('status', 'draft').like('acc_journal_lines.acc_accounts.code', '472%').order('number').limit(1).maybeSingle();
  return data ? { id: data.id, number: data.number, entry_date: data.entry_date } : null;
}
/** The highest monthly pay the law counts for one year of service, as it was on the day. */
export async function loadCeiling(s: SupabaseClient, day: string): Promise<{ top: number; from: string } | null> {
  const { data } = await s.from('pr_params').select('severance_ceiling, valid_from').lte('valid_from', day).order('valid_from', { ascending: false }).order('org_id', { nullsFirst: false }).limit(1).maybeSingle();
  return data ? { top: Number(data.severance_ceiling), from: data.valid_from } : null;
}
