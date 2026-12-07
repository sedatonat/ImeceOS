'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { str } from '@/lib/form';
import { fail } from '@/lib/fail';

const dataOf = (f: FormData) => {
  const d: Record<string, string> = {};
  f.forEach((v, k) => { if (k.startsWith('f_') && v.toString().trim()) d[k.slice(2)] = v.toString().trim(); });
  return d;
};

export async function createRecord(f: FormData) {
  const { supabase, user } = await requireActive();
  const path = str(f, 'path')!;
  const { data, error } = await supabase.from('module_records').insert({
    module_key: str(f, 'module_key'), domain: str(f, 'domain'), title: str(f, 'title'), project_id: str(f, 'project_id'), wps_code: str(f, 'wps_code'),
    status: str(f, 'status') ?? 'open', owner: str(f, 'owner'), due_date: str(f, 'due_date'), data: { ...dataOf(f), _desc: str(f, 'description') ?? '' },
  }).select('id, number').single();
  if (error) fail(error.message);
  await audit(supabase, user, 'record_create', data.id, { module: str(f, 'module_key'), number: data.number });
  redirect(`${path}/${data.id}`);
}
export async function updateRecord(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('module_records').update({
    title: str(f, 'title'), project_id: str(f, 'project_id'), wps_code: str(f, 'wps_code'), status: str(f, 'status'), owner: str(f, 'owner'), due_date: str(f, 'due_date'),
    data: { ...dataOf(f), _desc: str(f, 'description') ?? '' }, updated_at: new Date().toISOString(),
  }).eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, 'record_update', id, { status: str(f, 'status') });
  revalidatePath(str(f, 'path')!);
}
export async function deleteRecord(f: FormData) {
  const { supabase, user } = await requireActive();
  { const { error: dbErr } = await supabase.from('module_records').delete().eq('id', str(f, 'id')!); if (dbErr) fail(dbErr.message); }
  await audit(supabase, user, 'record_delete', str(f, 'id')!);
  redirect(str(f, 'back')!);
}
export async function addComment(f: FormData) {
  const { supabase } = await requireActive();
  { const { error: dbErr } = await supabase.from('record_comments').insert({ record_id: str(f, 'record_id'), body: str(f, 'body') }); if (dbErr) fail(dbErr.message); }
  revalidatePath(str(f, 'path')!);
}
