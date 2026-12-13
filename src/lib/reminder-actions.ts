'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail } from '@/lib/fail';
import { tx } from './tx';

export async function addReminder(f: FormData) {
  const { supabase } = await requireActive();
  const title = str(f, 'title'), due_date = str(f, 'due_date');
  if (!title || !due_date) fail(tx('For a reminder, enter what needs to be done and the date.'));
  const { error } = await supabase.from('core_reminders').insert({ record_type: str(f, 'record_type'), record_id: str(f, 'record_id'), title, due_date });
  if (error) fail(error.message);
  revalidatePath('/app', 'layout');
}

export async function finishReminder(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('core_reminders').update({ done_at: new Date().toISOString() }).eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  revalidatePath('/app', 'layout');
}
