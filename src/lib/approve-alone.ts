import type { SupabaseClient } from '@supabase/supabase-js';
import { alone, canAct, needsOther } from './approval';
import { fail } from './fail';

/** Nobody decides on what they prepared themselves, except where nobody else has the right. The database holds the same rule. */
export async function otherEyes(supabase: SupabaseClient, userId: string, makers: (string | null | undefined)[], perm: string, message: string) {
  if (await needsOther(supabase, userId, makers, perm)) fail(message);
}

/**
 * Where nobody but the sender could decide, sending is the approval: a second press would add nothing (a firm of one person).
 * The steps carry the sender's name and time like any other approval. Answers whether the record is approved now.
 */
export async function approveAlone(supabase: SupabaseClient, t: 'mr' | 'po', id: string, userId: string, isAdmin: boolean, chain: string[]) {
  for (const role of chain.slice(1)) if (!(await alone(supabase, role)) || !(await canAct(supabase, userId, isAdmin, role)).ok) return false;
  for (let step = 1; step < chain.length; step++) {
    const { error } = await supabase.from(`${t}_approvals`).update({ decision: 'approved', approver: userId, decided_at: new Date().toISOString() }).eq(`${t}_id`, id).eq('step', step);
    if (error) fail(error.message);
  }
  const { error } = chain.length > 1 ? await supabase.from(t).update({ status: 'approved' }).eq('id', id) : { error: null };
  if (error) fail(error.message);
  return true;
}
