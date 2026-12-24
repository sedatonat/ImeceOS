import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Board, Candidate, MoveKind, Mover, Opening, Plan, Rule } from './people-plan';
import { REGS } from './registers';
import { tx } from './tx';

const all = async <T>(q: () => any, key = 'id'): Promise<T[]> => { const { data, error } = await fetchAll<T>(q, key); if (error) throw new Error(error.message); return data; };

export async function loadBoard(s: SupabaseClient, from: string): Promise<Board> {
  const { data, error } = await s.rpc('hr_headcount_board', { p_from: from });
  if (error) throw new Error(error.message);
  return data as Board;
}
export const loadPlan = (s: SupabaseClient, from: string) => all<Plan>(() => s.from('hr_headcount').select('project_id, trade, month, planned').gte('month', from).order('project_id').order('month'), 'trade');
export const loadTradeTitles = (s: SupabaseClient) => all<{ title: string; trade: string }>(() => s.from('hr_trade_titles').select('title, trade'), 'title');
/** The word for a trade, as the timesheets use it. */
export function tradeNames(): (code?: string | null) => string {
  const by = new Map(REGS.find((r) => r.key === 'puantaj')?.fields.find((f) => f.key === 'trade')?.options ?? []);
  return (code) => (!code ? '—' : by.get(code) ?? (code === 'general' ? tx('General worker') : code));
}
export async function loadCountries(s: SupabaseClient) {
  const { data } = await s.from('projects').select('id, country').limit(500);
  const by = new Map((data ?? []).map((p) => [p.id as string, p.country as string | null]));
  return (id: string) => by.get(id) ?? null;
}
export const loadOpenings = (s: SupabaseClient) => all<Opening>(() => s.from('hr_openings').select('id, number, title, trade, project_id, unit_id, people, needed_on, reason, detail, status, owner_id, answer, opened_on, closed_on, created_by, created_at'));
/** Empty for people who may not see candidates. */
export const loadCandidates = (s: SupabaseClient, opening?: string) => all<Candidate>(() => { const q = s.from('hr_candidates').select('id, opening_id, name, phone, source, stage, stage_on, refused_by, note, employee_id, forgotten, created_at'); return opening ? q.eq('opening_id', opening) : q; });
export const loadRules = (s: SupabaseClient) => all<Rule>(() => s.from('hr_move_rules').select('id, kind, dept, who, code, title, days, auto, sort'));
export async function loadMovers(s: SupabaseClient, kind: MoveKind, from: string, to: string): Promise<Mover[]> {
  const { data, error } = await s.rpc('hr_moves', { p_kind: kind, p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Mover[]).sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name, 'tr'));
}
