'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HOME = '/app/reports/changes';

/** One or two sentences of the project for the meeting. The same person on the same day corrects them. */
export async function saveWord(f: FormData) {
  const { supabase, user } = await requireActive(), project = str(f, 'project')!, body = str(f, 'body');
  if (!body) fail(tx('Write at least one sentence'));
  await recall(() => supabase.from('rp_words').select('body').eq('project_id', project).eq('written_by', user.id).order('written_at', { ascending: false }).order('id').limit(1));
  const { data, error } = await supabase.rpc('rp_word_save', { p_project: project, p_body: body });
  if (error) fail(error);
  await audit(supabase, user, 'project_word', String(data), { body });
  for (const p of [HOME, '/app/alerts']) revalidatePath(p);
  ok(tx('Saved'), str(f, 'back') ?? HOME);
}
