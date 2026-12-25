'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { moneyIn, num, str } from '@/lib/form';
import { notNumber } from '@/lib/number';
import { tx } from '@/lib/tx';

const HERE = '/app/cost/final-accounts';
const again = () => { revalidatePath(HERE, 'layout'); };
/** Typed money, refused when it cannot be read. */
const paid = (f: FormData, k: string) => { const v = moneyIn(f, k); if (str(f, k) && v === null) fail(notNumber(str(f, k))); return v; };

export async function openFinal(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('fin_final_save', { p: { po: str(f, 'po'), taken_on: str(f, 'taken_on') } });
  if (error) fail(error);
  again();
  redirect(`${HERE}?id=${str(f, 'po')}`);
}
export async function saveFinal(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('fin_final_save', { p: { id: str(f, 'id'), taken_on: str(f, 'taken_on'), defects_until: str(f, 'defects_until'), keep_pct: num(f, 'keep_pct'), theirs: paid(f, 'theirs'), owner: str(f, 'owner'), note: str(f, 'note') } });
  if (error) fail(error);
  again();
}
export async function savePoint(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('fin_final_point', { p: { final: str(f, 'final'), id: str(f, 'id'), what: str(f, 'what'), theirs: paid(f, 'theirs'), ours: paid(f, 'ours'), settled: paid(f, 'settled'), why: str(f, 'why') } });
  if (error) fail(error);
  again();
}
export async function dropPoint(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('fin_final_point', { p: { final: str(f, 'final'), id: str(f, 'id'), drop: true } });
  if (error) fail(error);
  again();
}
export async function markFinal(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('fin_final_mark', { p_final: str(f, 'final'), p_key: str(f, 'key'), p_done: str(f, 'done') === '1', p_note: str(f, 'note') });
  if (error) fail(error);
  again();
}
export async function agreeFinal(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('fin_final_agree', { p: { id: str(f, 'id'), agreed: paid(f, 'agreed'), on: str(f, 'on'), signed_by: str(f, 'signed_by') } });
  if (error) fail(error);
  again();
}
export async function reopenFinal(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('fin_final_reopen', { p_id: str(f, 'id') });
  if (error) fail(error);
  again();
}
/** Writes the closing bill as a draft; the second time the bill that gives the rest of the retention back. */
export async function billFinal(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('fin_final_bill', { p_id: str(f, 'id'), p_claims: f.getAll('claim').map(String).filter(Boolean) });
  if (error) fail(error);
  again(); revalidatePath('/app/cost/progress-payments');
  ok(tx('The bill is written as a draft. It takes the usual approval.'), `/app/cost/progress-payments/${data}`);
}
export async function closeFinal(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('fin_final_close', { p_id: str(f, 'id') });
  if (error) fail(error);
  again();
}
