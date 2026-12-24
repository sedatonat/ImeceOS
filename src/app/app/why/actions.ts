'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { tx } from '@/lib/tx';

export async function askPermission(f: FormData) {
  const { supabase } = await requireActive();
  const { data: n, error } = await supabase.rpc('permission_ask', { p_key: str(f, 'p'), p_note: str(f, 'note') });
  if (error) fail(error.message);
  revalidatePath('/app/why');
  ok(tx('Your request was sent to {n} people.', { n: Number(n) }));
}
export async function answerRequest(f: FormData) {
  const { supabase } = await requireActive();
  const give = f.get('give') === '1';
  const { error } = await supabase.rpc('permission_answer', { p_id: str(f, 'id'), p_give: give, p_until: str(f, 'until'), p_note: str(f, 'note') });
  if (error) fail(error.message);
  revalidatePath('/app/why');
  ok(give ? tx('The action is open to this person now.') : tx('The request was refused.'));
}
