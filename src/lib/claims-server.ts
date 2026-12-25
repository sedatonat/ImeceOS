import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import { displayName } from './session';
import { dayDiff, type Deadline, type Form, type Silence } from './claims';

export type Project = { id: string; job_no: string; name: string };
export type TermRow = { contract_id: string; project_id: string; form: Form; notice_days: number; claim_days: number | null; answer_days: number | null; confirm_days: number; silence_days: number | null; silence_means: Silence | null; delay_rate_pct: number | null; delay_cap_pct: number | null; quantity_limit_pct: number | null; defects_months: number | null; law: string | null; forum: string | null; key_points: string | null; late_pct: number | null; stop_days: number | null };

/** People of the company, for "in charge" lists and names. */
export async function loadPeople(s: SupabaseClient) {
  const { data } = await fetchAll(() => s.from('profiles').select('id, first_name, last_name, email, title').eq('status', 'active'));
  const list = data.map((p) => ({ id: p.id as string, name: displayName(p), title: p.title as string | null })).filter((p) => p.name && !/^Ziyaretçi$/.test(p.name)).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const by = new Map(data.map((p) => [p.id as string, displayName(p)]));
  return { list, name: (id?: string | null) => (id ? by.get(id) ?? '—' : '—') };
}
export async function loadProjectNames(s: SupabaseClient) {
  const { data } = await s.from('projects').select('id, job_no, name').order('job_no').limit(500);
  const list = (data ?? []) as Project[], by = new Map(list.map((p) => [p.id, p]));
  return { list, of: (id?: string | null) => (id ? by.get(id) ?? null : null) };
}
export async function loadTerms(s: SupabaseClient) {
  const { data } = await s.from('ct_terms').select('*').order('contract_id').limit(1000);
  const list = (data ?? []) as TermRow[], by = new Map<string, TermRow>();
  for (const t of list) if (!by.has(t.project_id)) by.set(t.project_id, t);
  return { list, of: (project?: string | null) => (project ? by.get(project) ?? null : null) };
}
/** Every date that costs something when it is missed, the caller's own rows only (0140). */
export async function loadDeadlines(s: SupabaseClient): Promise<Deadline[]> {
  const { data, error } = await fetchAll<Deadline>(() => s.rpc('ct_deadlines'));
  if (error) throw new Error(error.message);
  return data;
}
/** Money asked and agreed per change event, in the currency of the contract; empty for people who may not see prices. */
export async function loadClaimMoney(s: SupabaseClient, ids: string[]) {
  const out = new Map<string, { asked: number; agreed: number; currency: string }>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await s.from('fin_change_events').select('id, fin_change_event_lines(rom_revenue), fin_prime_cos(status, fin_prime_contracts(currency), fin_prime_co_lines(revenue_amount))').in('id', ids.slice(i, i + 150));
    for (const e of (data ?? []) as any[]) {
      const live = (e.fin_prime_cos ?? []).filter((c: any) => !['void', 'rejected'].includes(c.status)), sum = (cs: any[]) => cs.reduce((a, c) => a + (c.fin_prime_co_lines ?? []).reduce((x: number, l: any) => x + Number(l.revenue_amount), 0), 0);
      const rom = (e.fin_change_event_lines ?? []).reduce((a: number, l: any) => a + Number(l.rom_revenue), 0);
      out.set(e.id, { asked: live.length ? sum(live) : rom, agreed: sum(live.filter((c: any) => c.status === 'approved')), currency: live[0]?.fin_prime_contracts?.currency ?? '' });
    }
  }
  return out;
}
export const leftOf = (due: string | null | undefined, today: string) => (due ? dayDiff(today, due) : null);
