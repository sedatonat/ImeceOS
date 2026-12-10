'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str, num } from '@/lib/form';
import { fail } from '@/lib/fail';

const why = (m: string) => (/row-level security/.test(m) ? 'Bunun için yetkiniz yok.' : /check constraint/.test(m) ? 'Tutar sıfırdan büyük olmalı.' : m);
const refresh = () => revalidatePath('/app', 'layout');

export async function addExpense(f: FormData) {
  const { supabase } = await requireActive();
  const spent_on = str(f, 'spent_on'), description = str(f, 'description'), amount = num(f, 'amount');
  if (!spent_on || !description || !amount) fail('Tarih, açıklama ve tutar gerekli.');
  const { error } = await supabase.from('exp_claims').insert({ spent_on, description, amount, currency: str(f, 'currency') ?? 'TRY', category: str(f, 'category') ?? 'other', project_id: str(f, 'project_id') });
  if (error) fail(why(error.message));
  refresh();
}

export async function decideExpense(f: FormData) {
  const { supabase } = await requireActive();
  const r = await supabase.from('exp_claims').update({ status: str(f, 'status') }).eq('id', str(f, 'id')!).select('id');
  if (r.error) fail(why(r.error.message));
  if (!r.data?.length) fail('Bunun için yetkiniz yok (kendi masrafınızı onaylayamazsınız).');
  refresh();
}

export async function withdrawExpense(f: FormData) {
  const { supabase } = await requireActive();
  const r = await supabase.from('exp_claims').delete().eq('id', str(f, 'id')!).select('id');
  if (r.error) fail(why(r.error.message));
  if (!r.data?.length) fail('Yalnız kendi bekleyen talebinizi geri çekebilirsiniz.');
  refresh();
}
