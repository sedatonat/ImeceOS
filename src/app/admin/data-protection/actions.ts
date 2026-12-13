'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/session';
import { str, num } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { tx } from '@/lib/tx';

const why = (m: string) => (/row-level security/.test(m) ? tx('This requires the “KVKK” (data protection) permission (organisation administrator).') : /check constraint/.test(m) ? tx('Write a reason when rejecting.') : m);

/** Take the request in progress, resolve it or reject it with a reason. */
export async function handlePrivacyRequest(f: FormData) {
  const { supabase } = await requireAdmin();
  const status = str(f, 'status');
  if (!status || !['in_progress', 'done', 'rejected'].includes(status)) fail(tx('Invalid status.'));
  const r = await supabase.from('core_privacy_requests').update({ status, answer: str(f, 'answer') }).eq('id', str(f, 'id')!).select('id');
  if (r.error) fail(why(r.error.message));
  if (!r.data?.length) fail(tx('You do not have permission for this.'));
  revalidatePath('/admin/data-protection');
  ok(tx('Request updated.'));
}

/** Erasure request: personal data on the personnel card is anonymised, transaction records stay without a name. */
export async function erasePrivacyRequest(f: FormData) {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc('core_privacy_erase', { p_request: str(f, 'id') });
  if (error) fail(why(error.message));
  revalidatePath('/admin/data-protection');
  ok(tx('Anonymised: {a} personnel card(s).', { a: data ?? 0 }));
}

export async function saveRetention(f: FormData) {
  const { supabase } = await requireAdmin();
  const keep_years = num(f, 'keep_years');
  if (!keep_years || keep_years < 1) fail(tx('The period must be at least 1 year.'));
  const r = await supabase.from('core_retention_rules').update({ keep_years, basis: str(f, 'basis') }).eq('id', str(f, 'id')!).select('id');
  if (r.error) fail(why(r.error.message));
  if (!r.data?.length) fail(tx('You do not have permission for this.'));
  revalidatePath('/admin/data-protection');
  ok(tx('Retention period saved.'));
}
