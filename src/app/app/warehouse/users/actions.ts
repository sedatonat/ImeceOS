'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { tx } from '@/lib/tx';

// The permission is checked by the database (warehouse.warehouse_users.create / delete).
export async function addAuthorised(f: FormData) {
  const { supabase, user } = await requireActive();
  const warehouse_id = String(f.get('warehouse_id') ?? ''), user_id = String(f.get('user_id') ?? '');
  if (!warehouse_id || !user_id) fail(tx('Choose a warehouse and a user.'));
  const { error } = await supabase.from('warehouse_users').insert({ warehouse_id, user_id });
  if (error) fail(error.message);
  await audit(supabase, user, 'warehouse_user_add', warehouse_id, { user_id });
  revalidatePath('/app/warehouse/users');
}
export async function removeAuthorised(f: FormData) {
  const { supabase, user } = await requireActive();
  const warehouse_id = String(f.get('warehouse_id')), user_id = String(f.get('user_id'));
  const { error } = await supabase.from('warehouse_users').delete().eq('warehouse_id', warehouse_id).eq('user_id', user_id);
  if (error) fail(error.message);
  await audit(supabase, user, 'warehouse_user_remove', warehouse_id, { user_id });
  revalidatePath('/app/warehouse/users');
}
