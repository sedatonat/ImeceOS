'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin, requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { audit } from '@/lib/audit';

export async function toggleRole(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const u = f.get('user_id')!.toString(), r = f.get('role_name')!.toString();
  const { error } = f.get('on') === '1' ? await supabase.from('user_roles').insert({ user_id: u, role_name: r }) : await supabase.from('user_roles').delete().eq('user_id', u).eq('role_name', r);
  if (error) fail(error.message);
  await audit(supabase, user, 'role_toggle', u, { role: r, on: f.get('on') });
  revalidatePath('/admin/roles');
}
export async function addDelegation(f: FormData) {
  const { supabase, user } = await requireActive();
  const { error } = await supabase.from('delegations').insert({ from_user: user.id, to_user: f.get('to_user'), role_name: f.get('role_name') || null, start_date: f.get('start_date') || undefined, end_date: f.get('end_date'), reason: f.get('reason') || null });
  if (error) fail(error.message);
  await audit(supabase, user, 'delegation_add', String(f.get('to_user')));
  revalidatePath('/app/account');
}
export async function removeDelegation(f: FormData) {
  const { supabase } = await requireActive();
  await supabase.from('delegations').delete().eq('id', f.get('id')!.toString());
  revalidatePath('/app/account');
}
