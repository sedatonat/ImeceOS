'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { humanError } from '@/lib/fail';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

/** Closes an open permit with a note. The database checks the permission and writes who closed it and when. */
export async function closePermit(id: string, note: string): Promise<{ error?: string }> {
  const { supabase, user } = await requireActive();
  if (!note.trim()) return { error: tx('Write a closing note.') };
  const { data, error } = await supabase.from('work_permits').update({ status: 'closed', close_note: note.trim().slice(0, 500) }).eq('id', id).in('status', ['open', 'suspended']).select('id');
  if (error) return { error: humanError(error) };
  if (!data?.length) return { error: tx('This permit is no longer open.') };
  await audit(supabase, user, 'permit_closed', id, { note: note.trim().slice(0, 500) });
  revalidatePath('/app/mod/hse');
  return {};
}
