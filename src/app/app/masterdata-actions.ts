'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail } from '@/lib/fail';
import { tx } from '@/lib/tx';

const str = (f: FormData, k: string) => (f.get(k)?.toString().trim() || null);

export async function addProject(f: FormData) {
  const { supabase, user } = await requireActive();
  const { error } = await supabase.from('projects').insert({ job_no: str(f, 'job_no'), name: str(f, 'name'), country: str(f, 'country'), ...(str(f, 'group_name') ? { group_name: str(f, 'group_name') } : {}) });
  if (error) fail(error.message.includes('duplicate') ? tx('This job number already exists.') : error.message);
  await audit(supabase, user, 'create_project', str(f, 'job_no') ?? '');
  revalidatePath('/app/projects');
}

export async function setProjectGroup(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('projects').update({ group_name: str(f, 'group_name') || null }).eq('id', str(f, 'id'));
  if (error) fail(error.message);
  revalidatePath('/app/projects');
  revalidatePath('/app/organization');
}

export async function setProjectActive(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, open = str(f, 'to') === 'open';
  const { error } = await supabase.from('projects').update({ is_active: open }).eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, open ? 'reopen_project' : 'close_project', id);
  revalidatePath('/app/projects');
}

export async function addVendor(f: FormData) {
  const { supabase, user } = await requireActive();
  const { error } = await supabase.from('vendors').insert({
    name: str(f, 'name'), vendor_type: str(f, 'vendor_type') ?? 'supplier', tax_no: str(f, 'tax_no'),
    country: str(f, 'country'), email: str(f, 'email'), phone: str(f, 'phone'),
  });
  if (error) fail(error.message.includes('duplicate') ? tx('A vendor with this tax number already exists (duplicate block).') : error.message);
  await audit(supabase, user, 'create_vendor', str(f, 'name') ?? '');
  revalidatePath('/app/vendors');
}

export async function setVendorStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  await supabase.from('vendors').update({ status: str(f, 'status') }).eq('id', str(f, 'id'));
  await audit(supabase, user, 'vendor_status', str(f, 'id') ?? '', { status: str(f, 'status') });
  revalidatePath('/app/vendors');
}
