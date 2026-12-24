// Reading for the four pages of 0151: project risks, board decisions, data health, closing a project.
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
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
