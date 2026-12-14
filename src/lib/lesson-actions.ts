'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail } from '@/lib/fail';

/** "I have read it" on a lesson shown on an MR / RFQ / PO (W3-10). One receipt per user, lesson and record. */
export async function markLessonRead(f: FormData) {
  const { supabase } = await requireActive();
  const lesson_id = str(f, 'lesson_id'), context_ref = str(f, 'context_ref') ?? '';
  if (!lesson_id) return;
  const { error } = await supabase.from('lesson_reads').upsert({ lesson_id, context_ref }, { onConflict: 'lesson_id,user_id,context_ref', ignoreDuplicates: true });
  if (error) fail(error);
  revalidatePath('/app', 'layout');
}
