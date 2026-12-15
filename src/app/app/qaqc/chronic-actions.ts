'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { tx } from '@/lib/tx';

/** Chronic nonconformity rule (0099). The database checks the right. */
export async function saveChronicRule(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const row = { org_id: org, min_count: num(f, 'min_count') ?? 3, window_days: num(f, 'window_days') ?? 90, same_by: str(f, 'same_by') ?? 'cause_vendor', updated_at: new Date().toISOString() };
  if (!Number.isInteger(row.min_count) || row.min_count < 2 || row.min_count > 50 || !Number.isInteger(row.window_days) || row.window_days < 7 || row.window_days > 730) fail(tx('The count must be 2 to 50 and the period 7 to 730 days.'));
  const { error } = await supabase.from('ncr_chronic_policy').upsert(row, { onConflict: 'org_id' });
  if (error) fail(error);
  await audit(supabase, user, 'ncr_chronic_policy', 'policy', { count: row.min_count, days: row.window_days, same: row.same_by });
  revalidatePath('/app/qaqc/chronic-policy');
  ok(tx('Chronic rule saved.'));
}
