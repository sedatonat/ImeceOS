// Reading for the four pages of 0151: project risks, board decisions, data health, closing a project.
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Board, Decision, Meeting, Member, Sign } from './board';
import type { HealthState } from './health';
import type { Closing, Step } from './project-closing';
import type { Look, Reserve, Risk, Signal } from './risks';

const call = async <T>(s: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> => { const { data, error } = await s.rpc(fn, args); if (error) throw new Error(error.message); return data as T; };
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const RISK = 'id, project_id, number, title, kind, cause, sign, chance, amount, currency, days, response, action, action_due, action_done, owner_id, review_on, reviewed_on, status, ended_on, end_note, real_amount, real_days, source, link, created_by, created_at';
export async function loadRisks(s: SupabaseClient): Promise<Risk[]> {
  const { data, error } = await fetchAll<any>(() => s.from('rk_risks').select(RISK));
  if (error) throw new Error(error.message);
  return data.map((r) => ({ ...r, amount: n(r.amount), real_amount: n(r.real_amount) }));
}
/** Every look of the last year, or all looks of one risk. */
export async function loadLooks(s: SupabaseClient, o: { risk?: string; from?: string }): Promise<Look[]> {
  const { data, error } = await fetchAll<any>(() => { let q = s.from('rk_notes').select('id, risk_id, on_day, status, chance, amount, currency, days, note, created_by, created_at'); if (o.risk) q = q.eq('risk_id', o.risk); if (o.from) q = q.gte('on_day', o.from); return q; });
  if (error) throw new Error(error.message);
  return data.map((r) => ({ ...r, amount: n(r.amount) }));
}
export const loadSignals = (s: SupabaseClient) => call<Signal[]>(s, 'rk_signals');
export const loadReserves = async (s: SupabaseClient) => (await call<any[]>(s, 'rk_reserves')).map((r) => ({ ...r, amount: Number(r.amount) }) as Reserve);

export async function loadBoards(s: SupabaseClient): Promise<Board[]> {
  const [b, m] = await Promise.all([s.from('bd_boards').select('id, name, kind, short, unit_id, project_id, every_days, is_active, note').order('created_at').order('short'), fetchAll<Member>(() => s.from('bd_members').select('board_id, person_id, duty, sort').order('board_id'), 'person_id')]);
  if (b.error || m.error) throw new Error((b.error ?? m.error)!.message);
  return (b.data ?? []).map((x) => ({ ...x, members: m.data.filter((y) => y.board_id === x.id).sort((p, q) => p.sort - q.sort) }) as Board);
}
export async function loadMeetings(s: SupabaseClient, from?: string): Promise<Meeting[]> {
  const { data, error } = await fetchAll<Meeting>(() => { const q = s.from('bd_meetings').select('id, board_id, on_day, place, held, present, minutes'); return from ? q.gte('on_day', from) : q; });
  if (error) throw new Error(error.message);
  return data;
}
export async function loadDecisions(s: SupabaseClient): Promise<{ list: Decision[]; signs: Sign[] }> {
  const [d, g] = await Promise.all([fetchAll<any>(() => s.from('bd_decisions').select('id, board_id, project_id, title, reason, needed_on, amount, currency, link, asked_by, asked_on, moved, status, number, way, meeting_id, decided_on, body, owner_id, due_on, done_on, done_note, registry, registry_on')),
    fetchAll<Sign>(() => s.from('bd_signs').select('decision_id, person_id, vote, signed_on').order('decision_id'), 'person_id')]);
  if (d.error || g.error) throw new Error((d.error ?? g.error)!.message);
  return { list: d.data.map((r) => ({ ...r, amount: n(r.amount) }) as Decision), signs: g.data };
}

export const loadHealth = async (s: SupabaseClient) => (await call<HealthState | null>(s, 'dh_state')) ?? { checks: [], before: {}, since: null };
export const loadClosing = (s: SupabaseClient, project?: string) => call<Closing[]>(s, 'pc_state', project ? { p_project: project } : {});
export async function loadSteps(s: SupabaseClient, project?: string): Promise<Step[]> {
  const { data, error } = await fetchAll<Step>(() => { const q = s.from('pc_steps').select('id, project_id, key, title, sort, owner_id, due_on, status, done_on, note'); return project ? q.eq('project_id', project) : q; });
  if (error) throw new Error(error.message);
  return data.sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title));
}
