// Reads what changed (0169).
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ClientChange, CostRecord, Finish, Moved, Word } from './changes';
import { fetchAll } from './fetch-all';

const all = async <T>(q: () => any, key: string | null = 'id'): Promise<T[]> => { const { data, error } = await fetchAll<T>(q, key); if (error) throw new Error(error.message); return data; };
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** The end of every programme on that day and now. */
export const loadFinishes = (s: SupabaseClient, since: string) => all<Finish>(() => s.rpc('pl_finish_on', { p_day: since }), 'project_id');
export async function loadMoved(s: SupabaseClient, project: string, since: string): Promise<Moved[]> {
  const { data, error } = await s.rpc('pl_moved_list', { p_project: project, p_day: since });
  if (error) throw new Error(error.message);
  return (data ?? []) as Moved[];
}
/** The month-end cost records in TRY; empty for people who may not see prices. */
export async function loadCostRecords(s: SupabaseClient, from: string): Promise<CostRecord[]> {
  const rows = await all<any>(() => s.from('fin_forecast_snapshots').select('id, project_id, period, revised_budget, actual, eac, revenue, data').gte('period', from));
  return rows.map((r) => ({ project_id: r.project_id, period: r.period, revised_budget: num(r.revised_budget), actual: num(r.actual), eac: num(r.eac), revenue: num(r.revenue), data: (Array.isArray(r.data) ? r.data : []).map((d: any) => ({ code: String(d.code), rb: Number(d.rb ?? 0), act: Number(d.act ?? 0), eac: Number(d.eac ?? 0) })) }));
}
export const loadWords = (s: SupabaseClient, from: string) => all<Word>(() => s.from('rp_words').select('id, project_id, body, written_by, written_at').gte('written_at', from));
/** Changes of the contract that the client has approved. */
export async function loadClientChanges(s: SupabaseClient, since: string): Promise<ClientChange[]> {
  const rows = await all<any>(() => s.from('fin_prime_cos').select('id, project_id, number, title, approved_at, schedule_days, fin_prime_contracts(currency), fin_prime_co_lines(revenue_amount)').eq('status', 'approved').gt('approved_at', since));
  return rows.map((c) => ({ id: c.id, project_id: c.project_id, number: c.number, title: c.title, approved_at: c.approved_at, days: Number(c.schedule_days ?? 0), amount: (c.fin_prime_co_lines ?? []).reduce((a: number, l: any) => a + Number(l.revenue_amount ?? 0), 0), currency: c.fin_prime_contracts?.currency ?? 'TRY' }));
}
/** What a cost code is called: in the budget of the project first, then in the company's own list. */
export async function loadCodeNames(s: SupabaseClient) {
  const [nodes, lines] = await Promise.all([s.from('wps_nodes').select('code, name'), all<{ project_id: string; wps_code: string; description: string | null }>(() => s.from('budget_lines').select('id, project_id, wps_code, description'))]);
  const own = new Map(lines.filter((l) => l.description).map((l) => [`${l.project_id}:${l.wps_code}`, l.description!])), general = new Map(((nodes.data ?? []) as { code: string; name: string }[]).map((n) => [n.code, n.name]));
  return (project: string, code: string) => own.get(`${project}:${code}`) ?? general.get(code) ?? general.get(code.split('.')[0]) ?? code;
}
