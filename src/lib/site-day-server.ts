import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from './claims';
import { fetchAll } from './fetch-all';
import type { Advice, Crew, Result, SiteDay, Talk, Ticket, TicketLine, Topic } from './site-day';

const num = <T extends Record<string, any>>(rows: any[] | null, ...keys: string[]) => (rows ?? []).map((r) => { const x = { ...r }; for (const k of keys) x[k] = r[k] === null || r[k] === undefined ? null : Number(r[k]); return x as T; });
const rows = async <T,>(q: PromiseLike<{ data: any; error: { message: string } | null }>) => { const { data, error } = await q; if (error) throw new Error(error.message); return (data ?? []) as T[]; };

export async function loadTickets(s: SupabaseClient, project?: string): Promise<Ticket[]> {
  return num<Ticket>(await rows(fetchAll(() => { const q = s.from('st_tickets').select('id, project_id, number, side, vendor_id, work_date, crew, place, work, asked_by, instruction_id, status, signer, signer_role, signed_at, signed_how, reason, currency, markup_pct, event_id, passed_on, created_by, created_at'); return project ? q.eq('project_id', project) : q; })), 'markup_pct');
}
export async function loadTicketSums(s: SupabaseClient, project?: string) {
  const list = num<{ ticket_id: string; lines: number; priced: number; cost: number }>(await rows(fetchAll(() => s.rpc('st_ticket_sums', { p_project: project ?? null }), 'ticket_id')), 'cost');
  return new Map(list.map((x) => [x.ticket_id, x]));
}
export const loadTicketLines = async (s: SupabaseClient, ticket: string) => num<TicketLine>(await rows(s.from('st_ticket_lines').select('id, ticket_id, sort, kind, what, people, qty, unit, total').eq('ticket_id', ticket).order('sort')), 'people', 'qty', 'total');

export const loadResults = async (s: SupabaseClient, from: string, to: string, project: string) => num<Result>(await rows(s.rpc('st_results', { p_from: from, p_to: to, p_project: project })), 'people', 'spent', 'extra', 'earned', 'lost');
export const loadSiteDays = async (s: SupabaseClient, from: string, to: string) => num<SiteDay>(await rows(s.rpc('st_site_days', { p_from: from, p_to: to })), 'people', 'spent', 'measured', 'earned');
export const loadLost = async (s: SupabaseClient, from: string, to: string, project?: string) => num<{ project_id: string; reason: string; hours: number; times: number }>(await rows(s.rpc('st_lost_hours', { p_from: from, p_to: to, p_project: project ?? null })), 'hours');
/** What an hour costs on each site; empty for people who may not see prices. */
export async function loadHourCosts(s: SupabaseClient) {
  const { data } = await s.from('st_rates').select('project_id, hour_cost, currency');
  return new Map((data ?? []).map((r) => [r.project_id as string, { cost: Number(r.hour_cost), currency: r.currency as string }]));
}
/** The last day with timesheets, at most yesterday. */
export async function lastSiteDay(s: SupabaseClient, today: string, project?: string): Promise<string> {
  let q = s.from('timesheets').select('work_date').lt('work_date', today).order('work_date', { ascending: false }).limit(1);
  if (project) q = q.eq('project_id', project);
  const { data } = await q;
  return data?.[0]?.work_date ?? addDays(today, -1);
}
export type Job = { id: string; project_id: string; name: string; unit: string; hours: number; crew: string | null; work_code: string | null; source: 'own' | 'tender'; is_active: boolean };
export const loadJobs = async (s: SupabaseClient, project: string) => num<Job>(await rows(s.from('st_jobs').select('id, project_id, name, unit, hours, crew, work_code, source, is_active').eq('project_id', project).order('crew').order('name')), 'hours');
export const loadJobRates = async (s: SupabaseClient, from: string, project: string) => new Map(num<{ job_id: string; qty: number; hours: number; first_day: string; last_day: string }>(await rows(s.rpc('st_job_rates', { p_from: from, p_project: project })), 'qty', 'hours').map((r) => [r.job_id, r]));
export const loadCrews = (s: SupabaseClient, days = 14) => rows<Crew>(s.rpc('st_crew_list', { p_days: days }));

export const loadTopics = (s: SupabaseClient) => rows<Topic>(s.from('hse_topics').select('id, code, title, title_en, points, points_en, permits, words, weather, is_active').order('title'));
export const loadTalks = (s: SupabaseClient, from: string, project?: string) => rows<Talk>(fetchAll(() => { const q = s.from('hse_talks').select('id, project_id, held_on, topic_id, title, crew, led_by, people, names, minutes, note, created_by').gte('held_on', from); return project ? q.eq('project_id', project) : q; }));
/** Best topics of each site first. */
export async function loadAdvice(s: SupabaseClient, project?: string) {
  const list = num<Advice>(await rows(fetchAll(() => s.rpc('hse_talk_advice', { p_project: project ?? null }).order('score', { ascending: false }).order('project_id'), 'topic_id')), 'score'), by = new Map<string, Advice[]>();
  for (const a of list.sort((x, y) => y.score - x.score || x.topic_id.localeCompare(y.topic_id))) by.set(a.project_id, [...(by.get(a.project_id) ?? []), a]);
  return by;
}
