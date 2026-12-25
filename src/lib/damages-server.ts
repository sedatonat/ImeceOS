import type { SupabaseClient } from '@supabase/supabase-js';
import type { Damage, DamageKind, DPaper, DStep, Hint, Policy, Terms } from './damages';
import { addDays } from './claims';
import { fetchAll } from './fetch-all';

const all = async <T>(q: () => any): Promise<T[]> => { const { data, error } = await fetchAll<T>(q); if (error) throw new Error(error.message); return data; };
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export const loadDamages = async (s: SupabaseClient, project?: string): Promise<Damage[]> =>
  (await all<any>(() => { const q = s.from('ct_damages').select('id, project_id, number, kind, on_day, place, what, guess, currency, source, paper_id, tell_by, told_on, file_no, expert, expert_on, claimed, offered, paid, lapses_on, state, closed_on, owner_id, created_by'); return project ? q.eq('project_id', project) : q; }))
    .map((d) => ({ ...d, guess: num(d.guess), claimed: num(d.claimed), offered: num(d.offered), paid: Number(d.paid) }));
/** Every insurance with what it promises, also the renewed ones: a damage belongs to the policy of its day. */
export async function loadPolicies(s: SupabaseClient): Promise<Policy[]> {
  const [papers, { data: terms }] = await Promise.all([
    all<any>(() => s.from('ct_papers').select('id, title, issuer, ref_no, project_id, issued_on, expires_on, status, currency, owner_id').eq('kind', 'insurance')),
    s.from('ct_policies').select('paper_id, covers, tell_days, excess, excess_pct, lapse_months, tell_who').order('paper_id'),
  ]);
  const by = new Map((terms ?? []).map((t) => [t.paper_id as string, { covers: t.covers as DamageKind[], tell_days: t.tell_days, excess: num(t.excess), excess_pct: num(t.excess_pct), lapse_months: t.lapse_months, tell_who: t.tell_who } as Terms]));
  return papers.map((p) => ({ ...p, terms: by.get(p.id) ?? null })).sort((a, b) => a.title.localeCompare(b.title, 'tr') || (a.ref_no ?? '').localeCompare(b.ref_no ?? ''));
}
/** Sites with a daily report in the last thirty days: the others are finished or have not begun. */
export const loadBusySites = async (s: SupabaseClient, today: string) => new Set((await all<{ project_id: string }>(() => s.from('daily_reports').select('project_id').gte('report_date', addDays(today, -30)))).map((r) => r.project_id));
export const loadDamagePapers = async (s: SupabaseClient): Promise<DPaper[]> => all<DPaper>(() => s.from('ct_damage_papers').select('id, damage_id, sort, what, got_on'));
export const loadDamageSteps = async (s: SupabaseClient): Promise<DStep[]> => (await all<any>(() => s.from('ct_damage_steps').select('id, damage_id, kind, on_day, amount, note, by_user, at'))).map((x) => ({ ...x, amount: num(x.amount) })).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
export async function loadHints(s: SupabaseClient): Promise<Hint[]> {
  const { data } = await fetchAll<any>(() => s.rpc('ct_damage_hints'), null);
  return data.map((h) => ({ ...h, amount: num(h.amount) }));
}
