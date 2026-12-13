'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str } from '@/lib/form';

export async function createFeedback(f: FormData) {
  const { supabase } = await requireActive();
  if (!str(f, 'title') || !str(f, 'module')) fail(tx('Module and title are required.'));
  const { data, error } = await supabase.from('feedback').insert({ module: str(f, 'module'), kind: str(f, 'kind') ?? 'idea', title: str(f, 'title'), body: str(f, 'body'), page_url: str(f, 'page_url'), priority: str(f, 'priority') ?? 'normal' }).select('id').single();
  if (error) fail(error.message);
  await supabase.from('feedback_votes').insert({ feedback_id: data!.id });
  redirect(`/app/feedback/${data!.id}`);
}
export async function toggleVote(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data } = await supabase.from('feedback_votes').select('feedback_id').eq('feedback_id', id).eq('user_id', user.id).maybeSingle();
  if (data) await supabase.from('feedback_votes').delete().eq('feedback_id', id).eq('user_id', user.id);
  else await supabase.from('feedback_votes').insert({ feedback_id: id });
  revalidatePath('/app/feedback'); revalidatePath(`/app/feedback/${id}`);
}
export async function addComment(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('feedback_comments').insert({ feedback_id: id, body: str(f, 'body') });
  if (error) fail(error.message);
  revalidatePath(`/app/feedback/${id}`);
}
export async function updateFeedback(f: FormData) {
  const { supabase, profile } = await requireActive();
  if (!['admin', 'manager'].includes(profile.role)) fail(tx('The product owner (manager) changes the status.'));
  const id = str(f, 'id')!;
  const status = str(f, 'status');
  if (status === 'released' && !str(f, 'release_note')) fail(tx('Write a release note for the Released status; it is sent to the requester.'));
  const { error } = await supabase.from('feedback').update({ status, priority: str(f, 'priority'), release_version: str(f, 'release_version'), release_note: str(f, 'release_note'), updated_at: new Date().toISOString() }).eq('id', id);
  if (error) fail(error.message);
  revalidatePath(`/app/feedback/${id}`); revalidatePath('/app/feedback');
}
