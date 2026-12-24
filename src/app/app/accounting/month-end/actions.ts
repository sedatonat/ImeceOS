'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str } from '@/lib/form';
import { dbMessage } from '@/lib/accounting';
import { tx } from '@/lib/tx';

const PATH = '/app/accounting/month-end';
/** Adds an own step of the company, or takes one off the list. */
export async function saveStep(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), title = str(f, 'title');
  if (!id && !title) fail(tx('Write the step.'));
  const { data, error } = id ? await supabase.from('acc_close_steps').update({ is_active: false }).eq('id', id).select('id') : await supabase.from('acc_close_steps').insert({ title, sort: Math.floor(Date.now() / 1000) % 2147483647 }).select('id');
  if (error || !data?.length) fail(error ? dbMessage(error, tx('month end steps')) : tx('Not allowed: {what}.', { what: tx('month end steps') }));
  revalidatePath(PATH);
}
export async function markStep(f: FormData) {
  const { supabase, user } = await requireActive();
  const step_id = str(f, 'step_id')!, period_id = str(f, 'period_id')!;
  const { error } = str(f, 'done') ? await supabase.from('acc_close_marks').delete().eq('step_id', step_id).eq('period_id', period_id) : await supabase.from('acc_close_marks').insert({ step_id, period_id, done_by: user.id });
  if (error) fail(dbMessage(error, tx('month end steps')));
  revalidatePath(PATH);
}
