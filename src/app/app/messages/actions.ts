'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail } from '@/lib/fail';
import { tx } from '@/lib/tx';
import { commentOn } from '@/lib/tasks-server';

/** messenger.message.send — writes into a channel the user can read (RLS: msg_can_read). Returns an error text or null. */
export async function sendMessage(channel: string, body: string, replyTo?: string | null): Promise<string | null> {
  const { supabase, user } = await requireActive();
  const text = body.trim();
  if (!text) return null;
  if (text.length > 4000) return tx('A message can be at most 4000 characters.');
  const { error } = await supabase.from('msg_messages').insert({ channel_id: channel, author_user_id: user.id, body: text, reply_to: replyTo || null });
  if (error) return error.message;
  await supabase.from('msg_reads').upsert({ user_id: user.id, channel_id: channel, read_at: new Date().toISOString() }, { onConflict: 'user_id,channel_id' });
  revalidatePath('/app/messages');
  return null;
}

/** messenger.card.write — a line in a card's conversation is a comment on the card. */
export async function sendCardComment(key: string, body: string): Promise<string | null> {
  const { supabase, user } = await requireActive();
  if (!body.trim()) return null;
  const err = await commentOn(supabase, user.id, key, body.slice(0, 4000));
  if (!err) revalidatePath('/app/messages');
  return err;
}

/** messenger.message.todo — puts a message on the person's own to-do list, with a link back to the conversation. */
export async function messageToTodo(f: FormData) {
  const { supabase } = await requireActive();
  const { data: m } = await supabase.from('msg_messages').select('channel_id, body').eq('id', str(f, 'id')!).maybeSingle();
  if (!m) fail(tx('The message was not found.'));
  const { error } = await supabase.from('tm_todos').insert({ title: m!.body.split('\n')[0].slice(0, 500), note: m!.body.includes('\n') || m!.body.length > 500 ? m!.body : null, source_link: `/app/messages?c=${m!.channel_id}` });
  if (error) fail(error.message);
  redirect('/app/tasks/my?pane=unlisted');
}

/** messenger.message.delete — only your own message. */
export async function deleteMessage(f: FormData) {
  const { supabase, user } = await requireActive();
  const { error } = await supabase.from('msg_messages').delete().eq('id', str(f, 'id')!).eq('author_user_id', user.id);
  if (error) fail(error.message);
  revalidatePath('/app/messages');
}

/** messenger.group.create — a named group with the chosen people (and yourself). */
export async function createGroup(f: FormData) {
  const { supabase, user } = await requireActive();
  const name = str(f, 'name');
  if (!name) fail(tx('Give the group a name.'));
  const people = Array.from(new Set([user.id, ...f.getAll('people').map(String).filter(Boolean)]));
  const { data: c, error } = await supabase.from('msg_channels').insert({ kind: 'group', name: name!.slice(0, 80), created_by: user.id }).select('id').single();
  if (error || !c) fail(error?.message ?? tx('The group could not be created.'));
  const { error: e2 } = await supabase.from('msg_members').insert(people.map((user_id) => ({ channel_id: c!.id, user_id })));
  if (e2) fail(e2.message);
  redirect(`/app/messages?c=${c!.id}`);
}

/** messenger.direct.open — opens the existing one-to-one chat with a person, or starts one. */
export async function openDirect(f: FormData) {
  const { supabase, user } = await requireActive();
  const other = str(f, 'person');
  if (!other || other === user.id) fail(tx('Choose a person.'));
  const { data: mine } = await supabase.from('msg_members').select('channel_id, msg_channels!inner(kind)').eq('user_id', user.id).eq('msg_channels.kind', 'direct');
  const ids = (mine ?? []).map((m: any) => m.channel_id);
  if (ids.length) {
    const { data: hit } = await supabase.from('msg_members').select('channel_id').in('channel_id', ids).eq('user_id', other!).limit(1);
    if (hit?.length) redirect(`/app/messages?c=${hit[0].channel_id}`);
  }
  const { data: people } = await supabase.rpc('msg_people');
  const nm = (id: string) => (people ?? []).find((p: any) => p.user_id === id)?.name ?? '';
  const { data: c, error } = await supabase.from('msg_channels').insert({ kind: 'direct', name: `${nm(user.id)} · ${nm(other!)}`.slice(0, 80) || '·', created_by: user.id }).select('id').single();
  if (error || !c) fail(error?.message ?? tx('The conversation could not be started.'));
  const { error: e2 } = await supabase.from('msg_members').insert([{ channel_id: c!.id, user_id: user.id }, { channel_id: c!.id, user_id: other! }]);
  if (e2) fail(e2.message);
  redirect(`/app/messages?c=${c!.id}`);
}
