'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/session';
import { fail } from '@/lib/fail';
import { audit } from '@/lib/audit';

export async function saveRules(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const { data: rules } = await supabase.from('notify_rules').select('event');
  for (const r of rules ?? []) {
    const patch = { email: f.get(`${r.event}_email`) === 'on', push: f.get(`${r.event}_push`) === 'on', digest: f.get(`${r.event}_digest`) === 'on' };
    const { error } = await supabase.from('notify_rules').update(patch).eq('event', r.event);
    if (error) fail(error.message);
  }
  await audit(supabase, user, 'notify_rules', 'ncr');
  revalidatePath('/admin/notifications');
}
