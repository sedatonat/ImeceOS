'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { MASTERS } from '@/lib/master';
import { tx } from '@/lib/tx';

export async function saveMaster(f: FormData) {
  const { supabase, user } = await requireActive();
  const m = MASTERS.find((x) => x.key === f.get('_m'));
  if (!m) fail(tx('No such table.'));
  const row: Record<string, any> = {};
  for (const fd of m.fields) {
    const v = f.get(fd.key)?.toString().trim() ?? '';
    if (fd.type === 'bool') row[fd.key] = f.get(fd.key) === 'on';
    else if (fd.type === 'num') row[fd.key] = v === '' ? null : Number(v.replace(',', '.'));
    else row[fd.key] = v === '' ? null : fd.key === 'code' ? v.toUpperCase() : v;
    if (fd.required && (row[fd.key] === null || row[fd.key] === '')) fail(tx('{field} is required.', { field: fd.label }));
  }
  const id = f.get('_id')?.toString();
  const { error } = id ? await supabase.from(m.table).update(row).eq('id', id) : await supabase.from(m.table).upsert(row);
  if (error) fail(error.message);
  await audit(supabase, user, 'master_save', m.table, row);
  revalidatePath('/app/master-data');
}
export async function deleteMaster(f: FormData) {
  const { supabase, user } = await requireActive();
  const m = MASTERS.find((x) => x.key === f.get('_m'));
  if (!m) fail(tx('No such table.'));
  let q: any = supabase.from(m.table).delete();
  for (const k of m.pk) q = q.eq(k, f.get('_pk_' + k)?.toString());
  const { error } = await q;
  if (error) fail(error.code === '23503' ? tx('This record is used by other records and cannot be deleted. Close or deactivate it.') : error.message);
  await audit(supabase, user, 'master_delete', m.table);
  revalidatePath('/app/master-data');
}
