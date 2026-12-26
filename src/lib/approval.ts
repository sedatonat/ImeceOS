import type { SupabaseClient } from '@supabase/supabase-js';
import { ROLES } from './master';
import { todayIst } from './day';

export const roleLabel = (k: string) => ROLES.find(([a]) => a === k)?.[1] ?? k;

/** The chain of a document: step 0 is always the sender, then the steps of the company (0174) whose amount is reached. A receipt has no amount. */
export async function buildChain(supabase: SupabaseClient, docType: 'mr' | 'po' | 'receipt', amountTry = Infinity) {
  const { data } = await supabase.rpc('approval_steps', { p_type: docType });
  return ['originator', ...((data ?? []) as { role_name: string; min_amount: number }[]).filter((s) => amountTry >= Number(s.min_amount ?? 0)).map((s) => s.role_name)];
}

/** "Not your own order" does not hold where nobody else could decide, as in a firm of one or two people. */
export const alone = async (supabase: SupabaseClient, role: string | null, perm: string | null = null) => !!(await supabase.rpc('approval_alone', { p_role: role, p_perm: perm })).data;
/** For a page: the reader prepared this and somebody else has to decide on it. Asks the database only about the reader's own records. */
export const needsOther = async (supabase: SupabaseClient, me: string, makers: (string | null | undefined)[], perm: string) => makers.includes(me) && !(await alone(supabase, null, perm));

/** May this user approve for this role? A role holder, their delegate or (when nobody holds the role) an admin. */
export async function canAct(supabase: SupabaseClient, userId: string, isAdmin: boolean, role: string) {
  const today = todayIst();
  const [{ data: holders }, { data: dels }] = await Promise.all([
    supabase.from('user_roles').select('user_id').eq('role_name', role),
    supabase.from('delegations').select('from_user, role_name').eq('to_user', userId).lte('start_date', today).gte('end_date', today),
  ]);
  const h = (holders ?? []).map((x) => x.user_id);
  if (h.includes(userId)) return { ok: true, via: 'role' as const };
  const d = (dels ?? []).find((x) => h.includes(x.from_user) && (!x.role_name || x.role_name === role));
  if (d) return { ok: true, via: 'delegation' as const, onBehalf: d.from_user };
  if (!h.length && (isAdmin || (await supabase.rpc('core_leads')).data)) return { ok: true, via: 'admin' as const };
  return { ok: false as const, holders: h };
}

/** TRY equivalent at the latest rate. */
export async function toTry(supabase: SupabaseClient, amount: number, currency?: string | null) {
  if (!currency || currency === 'TRY') return amount;
  const { data } = await supabase.from('exchange_rates').select('rate_try').eq('currency', currency).order('rate_date', { ascending: false }).limit(1).maybeSingle();
  return amount * Number(data?.rate_try ?? 1);
}
