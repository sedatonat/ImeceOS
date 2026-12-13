'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/session';
import { str, num } from '@/lib/form';
import { fail, ok } from '@/lib/fail';

const why = (m: string) => (/row-level security/.test(m) ? 'Bunun için “KVKK” yetkisi gerekir (kuruluş yöneticisi).' : /check constraint/.test(m) ? 'Reddederken gerekçe yazın.' : m);

/** Başvuruyu işleme al, sonuçlandır ya da gerekçeyle reddet. */
export async function handlePrivacyRequest(f: FormData) {
  const { supabase } = await requireAdmin();
  const status = str(f, 'status');
  if (!status || !['in_progress', 'done', 'rejected'].includes(status)) fail('Geçersiz durum.');
  const r = await supabase.from('core_privacy_requests').update({ status, answer: str(f, 'answer') }).eq('id', str(f, 'id')!).select('id');
  if (r.error) fail(why(r.error.message));
  if (!r.data?.length) fail('Bunun için yetkiniz yok.');
  revalidatePath('/admin/data-protection');
  ok('Başvuru güncellendi.');
}

/** Silme başvurusu: personel kartındaki kişisel veriler anonimleştirilir, işlem kayıtları adsız kalır. */
export async function erasePrivacyRequest(f: FormData) {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc('core_privacy_erase', { p_request: str(f, 'id') });
  if (error) fail(why(error.message));
  revalidatePath('/admin/data-protection');
  ok(`Anonimleştirildi: ${data ?? 0} personel kartı.`);
}

export async function saveRetention(f: FormData) {
  const { supabase } = await requireAdmin();
  const keep_years = num(f, 'keep_years');
  if (!keep_years || keep_years < 1) fail('Süre en az 1 yıl olmalı.');
  const r = await supabase.from('core_retention_rules').update({ keep_years, basis: str(f, 'basis') }).eq('id', str(f, 'id')!).select('id');
  if (r.error) fail(why(r.error.message));
  if (!r.data?.length) fail('Bunun için yetkiniz yok.');
  revalidatePath('/admin/data-protection');
  ok('Saklama süresi kaydedildi.');
}
