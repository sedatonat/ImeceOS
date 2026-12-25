'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, humanError, ok } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { moneyIn, num, str } from '@/lib/form';
import type { Choice, Kind } from '@/lib/negotiation';
import { tx } from '@/lib/tx';

const heads = (k: string | null) => (k === 'pco' ? 'fin_prime_cos' : 'fin_commitment_cos') as 'fin_prime_cos';
const fresh = () => ['/app/cost/contracts', '/app/cost/changes', '/app/cost/changes/negotiations', '/app/cost'].forEach((p) => revalidatePath(p));

/** Records an offer of one side. */
export async function addRound(f: FormData) {
  const { supabase, user } = await requireActive();
  const kind = str(f, 'kind'), id = str(f, 'id')!, amount = moneyIn(f, 'amount'), days = num(f, 'schedule_days');
  if (amount === null) fail(tx('Enter the offered amount.'));
  const { error } = await supabase.from('fin_co_rounds').insert({
    [kind === 'pco' ? 'prime_co_id' : 'commitment_co_id']: id, side: str(f, 'side') === 'us' ? 'us' : 'them', offered_on: str(f, 'offered_on') ?? undefined, amount,
    schedule_days: days === null ? null : Math.round(days), valid_until: str(f, 'valid_until'), note: str(f, 'note'), created_by: user.id,
  });
  if (error) fail(humanError(error));
  fresh();
}
export async function removeRound(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('fin_co_rounds').delete().eq('id', str(f, 'id')!).select('id');
  if (error) fail(humanError(error));
  if (!data?.length) fail(tx('Only the person who entered the offer can remove it.'));
  fresh();
}

/** Puts the change on hold until a condition is met, or lifts the hold. */
export async function setHold(f: FormData) {
  const { supabase, user } = await requireActive();
  const kind = str(f, 'kind'), id = str(f, 'id')!, lift = !!str(f, 'lift'), condition = lift ? null : str(f, 'hold_condition');
  const { data: org } = await supabase.rpc('current_org');
  const { data: may } = await supabase.rpc('has_perm', { p_org: org, p_key: 'maliyet.change_negotiation.change' });
  if (!may) fail(tx('You are not authorised for this action. If you need it, ask your administrator to add it to your role.'));
  if (!lift && !condition) fail(tx('Write what has to happen before the change can go on.'));
  const { error } = await supabase.from(heads(kind)).update({ hold_condition: condition, hold_until: lift ? null : str(f, 'hold_until') }).eq('id', id);
  if (error) fail(humanError(error));
  await audit(supabase, user, lift ? 'change_hold_lift' : 'change_hold', id, { kind, condition });
  fresh();
}

/** Saves the agreement line by line; lines left for later go to a new draft. */
export async function settle(kind: Kind, id: string, lines: Choice[]): Promise<{ error?: string }> {
  const { supabase, user } = await requireActive();
  const { data, error } = await supabase.rpc('fin_co_settle', { p_side: kind, p_co: id, p_lines: lines });
  if (error) return { error: humanError(error) };
  const made = data as { id: string | null; number: string | null };
  await audit(supabase, user, 'change_agreed', id, { kind, lines, moved_to: made.number });
  fresh();
  ok(made.number ? tx('Agreement saved. The lines left for later are in {n}.', { n: made.number }) : tx('Agreement saved.'));
  return {};
}
