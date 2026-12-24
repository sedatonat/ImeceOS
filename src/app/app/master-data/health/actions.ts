'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

/** This finding is right as it is (with the reason), or it goes back on the list (no reason). */
export async function leaveOut(f: FormData) {
  const { supabase, user } = await requireActive(), key = str(f, 'key')!, ref = str(f, 'ref')!, back = f.get('step') === 'back', note = str(f, 'note');
  const { error } = await supabase.rpc('dh_skip', { p_key: key, p_ref: ref, p_note: back ? null : note ?? '', p_until: null });
  if (error) fail(error);
  await audit(supabase, user, back ? 'data_check_back' : 'data_check_skip', ref, { key, note });
  for (const p of ['/app/master-data/health', '/app/alerts']) revalidatePath(p);
  ok(back ? tx('It is back on the list.') : tx('It has left the list. The reason stays with it.'), str(f, 'back') ?? '/app/master-data/health');
}
