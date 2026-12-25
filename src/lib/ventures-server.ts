import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Call, Matter, Money, Part, Partner, Venture, Vote } from './ventures';

const all = async <T>(q: () => any): Promise<T[]> => { const { data, error } = await fetchAll<T>(q); if (error) throw new Error(error.message); return data; };
const nums = <T extends Record<string, any>>(r: T, ...keys: (keyof T)[]): T => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, r[k] === null || r[k] === undefined ? null : Number(r[k])])) });

export type Ventures = { list: Venture[]; partners: Partner[]; of: (id: string) => Partner[]; byProject: (id: string) => Venture | undefined };
export async function loadVentures(s: SupabaseClient): Promise<Ventures> {
  const [list, partners] = await Promise.all([
    all<Venture>(() => s.from('jv_ventures').select('id, project_id, name, form, currency, signed_on, call_days, late_pct, both_over, both_for, quiet_days, split_rule, owner_id, closed_on, note')),
    all<Partner>(() => s.from('jv_partners').select('id, venture_id, sort, name, share, ours, lead, does, person, contact')),
  ]);
  const ps = partners.map((p) => nums(p, 'share')).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'tr'));
  const vs = list.map((v) => nums(v, 'late_pct', 'both_over')).sort((a, b) => Number(!!a.closed_on) - Number(!!b.closed_on) || a.name.localeCompare(b.name, 'tr'));
  return { list: vs, partners: ps, of: (id) => ps.filter((p) => p.venture_id === id), byProject: (id) => vs.find((v) => v.project_id === id) };
}
export type Books = { calls: Call[]; parts: Part[]; moves: Money[] };
export async function loadBooks(s: SupabaseClient, venture?: string): Promise<Books> {
  const of = <T>(table: string, cols: string) => all<T>(() => { const q = s.from(table).select(cols); return venture ? q.eq('venture_id', venture) : q; });
  const [calls, parts, moves] = await Promise.all([
    of<Call>('jv_calls', 'id, venture_id, number, asked_on, due_on, amount, why'), fetchAll<Part & { id?: string }>(() => s.from('jv_call_parts').select('call_id, partner_id, amount').order('call_id').order('partner_id'), null),
    of<Money>('jv_moves', 'id, venture_id, partner_id, on_day, kind, amount, call_id, what, agreed_on, created_by'),
  ]);
  if (parts.error) throw new Error(parts.error.message);
  const ids = new Set(calls.map((c) => c.id));
  return { calls: calls.map((c) => nums(c, 'amount')).sort((a, b) => b.due_on.localeCompare(a.due_on) || b.number.localeCompare(a.number)), parts: parts.data.filter((p) => ids.has(p.call_id)).map((p) => nums(p, 'amount')), moves: moves.map((m) => nums(m, 'amount')).sort((a, b) => b.on_day.localeCompare(a.on_day) || a.id.localeCompare(b.id)) };
}
export async function loadMatters(s: SupabaseClient): Promise<{ matters: Matter[]; votes: Vote[] }> {
  const [matters, votes] = await Promise.all([
    all<Matter>(() => s.from('jv_matters').select('id, venture_id, number, title, why, amount, asked_on, needed_on, state, settled_on, result, created_by')),
    fetchAll<Vote & { id?: string }>(() => s.from('jv_votes').select('matter_id, partner_id, vote, on_day, silent, person, note').order('matter_id').order('partner_id'), null),
  ]);
  if (votes.error) throw new Error(votes.error.message);
  return { matters: matters.map((m) => nums(m, 'amount')), votes: votes.data };
}
