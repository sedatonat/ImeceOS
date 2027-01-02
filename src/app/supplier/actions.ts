'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { fail, ok } from '@/lib/fail';
import { bool, str } from '@/lib/form';
import { portal } from '@/lib/supplier';
import { tx } from '@/lib/tx';

// Forms of the supplier pages. The database finds the firm of the caller by itself and checks every step (0189).
/** "We are interested": the firm joins an RFQ that is open to everybody, and lands in it. */
export async function join(f: FormData) {
  const rfq = str(f, 'rfq')!, { error } = await createClient().rpc('sp_join', { p_rfq: rfq });
  if (error) fail(error);
  revalidatePath('/supplier', 'layout');
  redirect(portal(`/rfq/${rfq}`));
}

export async function answerInvitation(f: FormData) {
  const yes = str(f, 'answer') === 'yes';
  if (yes && !bool(f, 'terms')) fail(tx('Tick the box: you accept the rules of this RFQ.'));
  const { error } = await createClient().rpc('sp_answer', { p_rfq: str(f, 'rfq'), p_answer: yes ? 'yes' : 'no', p_terms: yes, p_reason: yes ? null : str(f, 'reason'), p_note: yes ? null : str(f, 'note') });
  if (error) fail(error);
  revalidatePath('/supplier', 'layout');
  ok(yes ? tx('Thank you. You can fill in your prices now.') : tx('Your answer has reached the buyer.'));
}

export async function acknowledge(f: FormData) {
  const { error } = await createClient().rpc('sp_ack', { p_addendum: str(f, 'id') });
  if (error) fail(error);
  revalidatePath('/supplier', 'layout');
}

export async function addPerson(f: FormData) {
  const { error } = await createClient().rpc('sp_person_save', { p_org: str(f, 'org'), p_email: str(f, 'email') ?? '', p_name: str(f, 'name') });
  if (error) fail(error);
  revalidatePath('/supplier/firm');
  ok(tx('Added. The person signs in with this address and gets a code by e-mail.'));
}

export async function changePerson(f: FormData) {
  const what = str(f, 'what');
  const { error } = await createClient().rpc('sp_person_set', { p_id: str(f, 'id'), p_role: what === 'owner' || what === 'member' ? what : null, p_blocked: what === 'close' ? true : what === 'open' ? false : null });
  if (error) fail(error);
  revalidatePath('/supplier/firm');
}

export async function saveMe(f: FormData) {
  const lang = str(f, 'lang') === 'en' ? 'en' : 'tr';
  const { error } = await createClient().rpc('sp_me_save', { p_name: str(f, 'name'), p_phone: str(f, 'phone'), p_lang: lang, p_mail_on: bool(f, 'mail_on') });
  if (error) fail(error);
  (await cookies()).set('lang', lang, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  revalidatePath('/supplier', 'layout');
  ok(tx('Saved'));
}
