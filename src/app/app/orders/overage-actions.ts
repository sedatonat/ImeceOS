'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, str } from '@/lib/form';
import { readTiers } from '@/lib/overage';
import { tx } from '@/lib/tx';

// Over-quantity approval (0099). Requests and decisions are written only by database functions, which check every right.

export async function requestOverage(f: FormData) {
  const { supabase, user } = await requireActive();
  const po_id = str(f, 'po_id')!;
  const { error } = await supabase.rpc('po_overage_request', { p_po: po_id, p_reason: str(f, 'reason') ?? '' });
  if (error) fail(error);
  await audit(supabase, user, 'po_overage_request', po_id);
  revalidatePath(`/app/orders/${po_id}`);
  ok(tx('Overage recorded.'));
}

export async function decideOverage(f: FormData) {
  const { supabase, user } = await requireActive();
  const step = str(f, 'step_id') ?? str(f, 'id')!;
  const approve = str(f, 'decision') !== 'rejected';
  const { error } = await supabase.rpc('po_overage_decide', { p_step: step, p_approve: approve, p_remarks: str(f, 'remarks') });
  if (error) fail(error);
  await audit(supabase, user, approve ? 'po_overage_approve' : 'po_overage_reject', step);
  revalidatePath('/app', 'layout');
  ok(tx('Decision saved.'));
}

export async function saveOveragePolicy(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const tiers = readTiers([0, 1, 2, 3, 4, 5].map((i) => ({ upto: moneyIn(f, `upto_${i}`), approver: str(f, `approver_${i}`) })));
  const enabled = bool(f, 'enabled');
  const { error } = await supabase.from('po_overage_policy').upsert({ org_id: org, enabled, tiers }, { onConflict: 'org_id' });
  if (error) fail(error);
  await audit(supabase, user, 'po_overage_policy', 'policy', { enabled, tiers });
  revalidatePath('/app/orders/overage-policy');
  ok(tx('Over-quantity rules saved.'));
}
