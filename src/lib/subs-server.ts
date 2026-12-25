import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Seat, Sub, SubCount, Turn } from './subs';

export async function loadSubs(s: SupabaseClient): Promise<{ subs: Sub[]; counts: Map<string, SubCount> }> {
  const [subs, counts] = await Promise.all([fetchAll<Sub>(() => s.from('it_subs').select('id, name, supplier, vendor_id, use_for, per, seats, price, every, currency, owner_id, renews_on, months, notice_days, self_renews, next_step, next_seats, next_why, decided_on, decided_by, used_on, ended_on, note')), s.rpc('it_sub_counts')]);
  for (const r of [subs, counts]) if (r.error) throw new Error(r.error.message);
  return { subs: subs.data.map((x) => ({ ...x, price: Number(x.price) })), counts: new Map(((counts.data ?? []) as SubCount[]).map((c) => [c.sub_id, c])) };
}
export async function loadSeats(s: SupabaseClient, sub: string): Promise<Seat[]> {
  const { data, error } = await fetchAll<Seat>(() => s.rpc('it_sub_seats', { p_sub: sub }), null);
  if (error) throw new Error(error.message);
  return data;
}
export async function loadTurns(s: SupabaseClient, sub: string): Promise<Turn[]> {
  const { data } = await s.from('it_sub_turns').select('id, on_day, what, seats, yearly, why, by_user').eq('sub_id', sub).order('on_day', { ascending: false }).order('id').limit(20);
  return ((data ?? []) as Turn[]).map((t) => ({ ...t, yearly: t.yearly === null ? null : Number(t.yearly) }));
}
