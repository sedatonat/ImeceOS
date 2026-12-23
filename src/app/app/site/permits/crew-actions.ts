'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { humanError } from '@/lib/fail';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

export type Found = { id: string; reg_no: string; name: string; title: string | null };
export type Added = { error?: string; training?: 'valid' | 'expired' | 'missing'; told?: 'manager' | 'hr' | 'nobody' };

/** People of the company by name or employee number; the database gives names only to those who manage permit crews. */
export async function findPeople(q: string): Promise<Found[]> {
  const { supabase } = await requireActive();
  const { data } = await supabase.rpc('hse_find_people', { p_q: q.slice(0, 80) });
  return (data ?? []) as Found[];
}

/** Adds a person. The database looks up the safety training and tells the manager when it has expired; the person is added either way. */
export async function addPerson(permit: string, employee: string): Promise<Added> {
  const { supabase, user } = await requireActive();
  const { data, error } = await supabase.from('hse_permit_crew').insert({ permit_id: permit, employee_id: employee }).select('training, told').single();
  if (error) return { error: error.code === '23505' ? tx('This person is already on the permit.') : humanError(error) };
  await audit(supabase, user, 'permit_crew_add', permit, { employee, training: data.training });
  revalidatePath('/app/site/permits');
  return data as Added;
}

export async function removePerson(permit: string, id: string): Promise<{ error?: string }> {
  const { supabase, user } = await requireActive();
  const { data, error } = await supabase.from('hse_permit_crew').delete().eq('id', id).select('employee_id');
  if (error) return { error: humanError(error) };
  if (!data?.length) return { error: humanError({ code: '42501' }) };
  await audit(supabase, user, 'permit_crew_remove', permit, { employee: data[0].employee_id });
  revalidatePath('/app/site/permits');
  return {};
}
