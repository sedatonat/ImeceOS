'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { moneyIn, num, str } from '@/lib/form';
import { notNumber } from '@/lib/number';

const again = () => { revalidatePath('/app/accounting/follow-up'); revalidatePath('/app/cost/cash-weeks'); };

export async function addChase(f: FormData) {
  const { supabase } = await requireActive(), amount = moneyIn(f, 'promise_amount');
  if (str(f, 'promise_amount') && amount === null) fail(notNumber(str(f, 'promise_amount')));
  const { error } = await supabase.rpc('acc_chase_add', { p: { party: str(f, 'party'), invoice: str(f, 'invoice'), kind: str(f, 'kind'), on: str(f, 'on'), person: str(f, 'person'), says: str(f, 'says'), promise_on: str(f, 'promise_on'), promise_amount: amount, currency: str(f, 'currency'), next_on: str(f, 'next_on') } });
  if (error) fail(error);
  again();
}
export async function closeChase(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('acc_chase_close', { p_id: str(f, 'id'), p_result: str(f, 'result') });
  if (error) fail(error);
  again();
}
export async function dropChase(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('acc_chase_drop', { p_id: str(f, 'id') });
  if (error) fail(error);
  again();
}
export async function saveSteps(f: FormData) {
  const { supabase } = await requireActive();
  const rows = Array.from({ length: 6 }, (_, i) => ({ days: num(f, `days${i}`), kind: str(f, `kind${i}`) })).filter((r) => r.days !== null && r.kind);
  const { error } = await supabase.rpc('acc_chase_steps_save', { p: rows });
  if (error) fail(error);
  again();
}
