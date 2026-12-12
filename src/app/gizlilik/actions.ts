'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { CONSENTS } from './metin';

/** Güncel aydınlatma metnini ve kullanım koşulunu onayla (sağlayıcıyla girenler ve metin sürümü değişince). */
export async function giveConsent() {
  const { supabase, user } = await requireActive();
  const { error } = await supabase.from('core_consents').upsert(CONSENTS.map((c) => ({ user_id: user.id, kind: c.kind, version: c.version })), { onConflict: 'user_id,kind,version', ignoreDuplicates: true });
  if (error) fail(error.message);
  revalidatePath('/gizlilik');
  ok('Onayınız kaydedildi.', '/gizlilik');
}

/** İlgili kişi başvurusu: erişim, düzeltme, silme. Son tarih (30 gün) veritabanında konur. */
export async function openPrivacyRequest(f: FormData) {
  const { supabase } = await requireActive();
  const kind = str(f, 'kind');
  if (!kind || !['access', 'rectify', 'erase'].includes(kind)) fail('Başvuru türünü seçin.');
  const { error } = await supabase.from('core_privacy_requests').insert({ kind, detail: str(f, 'detail') });
  if (error) fail(/null value|row-level/.test(error.message) ? 'Başvuru için bir kuruluşa üye olmanız gerekir; [İletişim e-postası] adresine yazabilirsiniz.' : error.message);
  revalidatePath('/gizlilik');
  ok('Başvurunuz alındı; en geç 30 gün içinde yanıtlanır.', '/gizlilik');
}
