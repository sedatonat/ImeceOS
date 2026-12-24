'use server';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { orgPath } from '@/lib/storage-path';
import { tx } from '@/lib/tx';

/** Which record types keep files this way, and who may add or delete them, is written in one place: the database (core_file_perm). */
const known = async (s: SupabaseClient, type: string) => !!(await s.rpc('core_file_perm', { p_type: type })).data;
const refresh = (f: FormData) => { const b = str(f, 'back') ?? '/app'; if (b.startsWith('/app')) revalidatePath(b.split('?')[0]); };

export async function addRecordFile(f: FormData) {
  const { supabase, user } = await requireActive();
  const file = f.get('file') as File | null, doc_type = str(f, 'doc_type') ?? '', doc_id = str(f, 'doc_id') ?? '';
  if (!file?.size) fail(tx('Select a file.'));
  if (!/^[0-9a-f-]{36}$/.test(doc_id) || !(await known(supabase, doc_type))) fail(tx('Record not found'));
  const path = await orgPath(supabase, `${doc_type}/${doc_id}/${Date.now()}-${file!.name.replace(/[^\w.\-]+/g, '_')}`);
  const up = await supabase.storage.from('attachments').upload(path, file!, { contentType: file!.type || 'application/octet-stream' });
  if (up.error) fail(up.error.message);
  const { error } = await supabase.from('attachments').insert({ doc_type, doc_id, category: 'general', file_name: file!.name, storage_path: path, size_bytes: file!.size, uploaded_by: user.id });
  if (error) { await supabase.storage.from('attachments').remove([path]); fail(error.message); }
  await audit(supabase, user, 'attach', `${doc_type}:${doc_id}`, { file: file!.name });
  refresh(f);
  ok(tx('File added'));
}

export async function removeRecordFile(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data } = await supabase.from('attachments').select('id, doc_type, doc_id, file_name, storage_path').eq('id', str(f, 'id') ?? '').maybeSingle();
  if (!data || !(await known(supabase, data.doc_type))) return fail(tx('Record not found'));
  const { data: gone, error } = await supabase.from('attachments').delete().eq('id', data.id).select('id');
  if (error || !gone?.length) fail(error?.message ?? tx('You do not have permission for this action.'));
  await supabase.storage.from('attachments').remove([data.storage_path]);
  await audit(supabase, user, 'attachment_delete', `${data.doc_type}:${data.doc_id}`, { file: data.file_name });
  refresh(f);
  ok(tx('File deleted'));
}
