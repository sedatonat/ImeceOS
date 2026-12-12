'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { decideLeaveCore } from './actions';
import { expenseDecided } from './notices';

/** "Bugün" ekranında tek tıkla izin onayı. */
export async function approveLeaveToday(f: FormData) {
  ok(await decideLeaveCore(f));
}

/** "Bugün" ekranında tek tıkla masraf onayı (kural veritabanında: kendi masrafına karar verilemez). */
export async function approveExpenseToday(f: FormData) {
  const { supabase, user } = await requireActive();
  const status = str(f, 'decision') === 'rejected' ? 'rejected' : 'approved';
  const r = await supabase.from('exp_claims').update({ status }).eq('id', str(f, 'id')!).eq('status', 'pending').select('id, status, description, amount, currency, requested_by');
  if (r.error) fail(r.error.message);
  if (!r.data?.length) fail('Bunun için yetkiniz yok (kendi masrafınızı onaylayamazsınız).');
  await expenseDecided(supabase, user.id, r.data[0]);
  revalidatePath('/app', 'layout');
  ok(status === 'approved' ? 'Masraf onaylandı.' : 'Masraf reddedildi.');
}
