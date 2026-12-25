'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { tx } from '@/lib/tx';
import { CONSENTS } from './metin';

/** Accept the current privacy notice and terms of use (provider sign-ins, and when the text version changes). */
export async function giveConsent() {
  const { supabase, user } = await requireActive();
  const { error } = await supabase.from('core_consents').upsert(CONSENTS.map((c) => ({ user_id: user.id, kind: c.kind, version: c.version })), { onConflict: 'user_id,kind,version', ignoreDuplicates: true });
  if (error) fail(error.message);
  revalidatePath('/privacy');
  ok(tx('Your consent has been saved.'), '/privacy');
}

/** Data subject request: access, correction, erasure. The due date (30 days) is set in the database. */
export async function openPrivacyRequest(f: FormData) {
  const { supabase } = await requireActive();
  const kind = str(f, 'kind');
  if (!kind || !['access', 'rectify', 'erase'].includes(kind)) fail(tx('Select the request type.'));
  const { error } = await supabase.from('core_privacy_requests').insert({ kind, detail: str(f, 'detail') });
  if (error) fail(/null value|row-level/.test(error.message) ? tx('You must be a member of an organisation to submit a request; you can write to [Contact email].') : error.message);
  revalidatePath('/privacy');
  ok(tx('Your request has been received; it will be answered within 30 days at the latest.'), '/privacy');
}
