'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { tx } from '@/lib/tx';

/** Time limits on a change event: awareness date, notice period (default 28 days, FIDIC 20.2.1), notice date, extension of time, claim. */
export async function saveNotice(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const int = (k: string) => { const v = num(f, k); return v === null ? null : Math.round(Number(v)); };
  const row = {
    aware_date: str(f, 'aware_date'), notice_days: int('notice_days') ?? 28, notice_date: str(f, 'notice_date'),
    eot_days: int('eot_days'), eot_granted_days: int('eot_granted_days'), claim_status: str(f, 'claim_status') ?? 'none',
  };
  if (row.notice_date && row.aware_date && row.notice_date < row.aware_date) fail(tx('The notice date cannot be before the awareness date.'));
  if (row.claim_status !== 'none' && !row.notice_date) fail(tx('A notice date must be entered first for a claim.'));
  const { error } = await supabase.from('fin_change_events').update(row).eq('id', id);
  if (error) fail(/row-level security/.test(error.message) ? tx('You do not have permission for this action.') : error.message);
  revalidatePath(`/app/cost/changes/${id}`);
  revalidatePath('/app/cost/changes');
}
