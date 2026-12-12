'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';

/** Değişiklik olayında süre: farkına varma tarihi, bildirim süresi (varsayılan 28 gün, FIDIC 20.2.1), bildirim tarihi, süre uzatımı, hak talebi. */
export async function saveNotice(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const int = (k: string) => { const v = num(f, k); return v === null ? null : Math.round(Number(v)); };
  const row = {
    aware_date: str(f, 'aware_date'), notice_days: int('notice_days') ?? 28, notice_date: str(f, 'notice_date'),
    eot_days: int('eot_days'), eot_granted_days: int('eot_granted_days'), claim_status: str(f, 'claim_status') ?? 'none',
  };
  if (row.notice_date && row.aware_date && row.notice_date < row.aware_date) fail('Bildirim tarihi farkına varma tarihinden önce olamaz.');
  if (row.claim_status !== 'none' && !row.notice_date) fail('Hak talebi için önce bildirim tarihi girilmeli.');
  const { error } = await supabase.from('fin_change_events').update(row).eq('id', id);
  if (error) fail(/row-level security/.test(error.message) ? 'Bu işlem için yetkiniz yok.' : error.message);
  revalidatePath(`/app/maliyet/degisiklik/${id}`);
  revalidatePath('/app/maliyet/degisiklik');
}
