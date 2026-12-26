'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { decideLeaveCore } from './actions';
import { expenseDecided } from './notices';
import { tx } from '@/lib/tx';

/** One-click leave approval on the "Today" screen. */
export async function approveLeaveToday(f: FormData) {
  ok(await decideLeaveCore(f));
}

/** One-click expense approval on the "Today" screen (rule in the database: you cannot decide on your own expense). */
export async function approveExpenseToday(f: FormData) {
  const { supabase, user } = await requireActive();
  const status = str(f, 'decision') === 'rejected' ? 'rejected' : 'approved';
  const r = await supabase.from('exp_claims').update({ status, decision_note: str(f, 'remarks') }).eq('id', str(f, 'id')!).eq('status', 'pending').select('id, status, description, amount, currency, requested_by, decision_note');
  if (r.error) fail(r.error.message);
  if (!r.data?.length) fail(tx('You do not have permission for this (you cannot approve your own expense).'));
  await expenseDecided(supabase, user.id, r.data[0]);
  revalidatePath('/app', 'layout');
  ok(status === 'approved' ? tx('Expense approved.') : tx('Expense rejected.'));
}
