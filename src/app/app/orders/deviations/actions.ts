'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { DEVIATION_TYPES } from '@/lib/quote-policy';
import { notify } from '@/lib/notify';
import { tx } from '@/lib/tx';

// Procedure deviations (W3-04, 0093). The database checks the rights, the requester ≠ approver rule and one decision only.

export async function requestDeviation(f: FormData) {
  const { supabase, user } = await requireActive();
  const po_id = str(f, 'po_id');
  const deviation_type = str(f, 'deviation_type');
  const justification = str(f, 'justification') ?? '';
  if (!po_id) fail(tx('Select the order.'));
  if (!deviation_type || !(DEVIATION_TYPES as readonly string[]).includes(deviation_type)) fail(tx('Select the deviation type.'));
  if (justification.length < 10) fail(tx('Write a justification of at least 10 characters.'));
  const { data, error } = await supabase.from('proc_deviations').insert({ po_id, deviation_type, justification }).select('id').single();
  if (error) fail(error.message);
  await audit(supabase, user, 'proc_deviation_request', data.id, { po_id, deviation_type });
  revalidatePath('/app/orders/deviations'); revalidatePath(`/app/orders/${po_id}`);
  ok(tx('Deviation request saved; it waits for approval.'));
}

export async function decideDeviation(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const status = str(f, 'status');
  if (status !== 'approved' && status !== 'rejected') fail(tx('Select a decision.'));
  const note = str(f, 'decision_note');
  if (status === 'rejected' && !note) fail(tx('A note is required to reject.'));
  const { data, error } = await supabase.from('proc_deviations').update({ status, decision_note: note }).eq('id', id).select('po_id, requested_by').single();
  if (error) fail(error.message);
  await audit(supabase, user, 'proc_deviation_decide', id, { status });
  if (data?.requested_by) await notify(supabase, { event: 'approval', userIds: [data.requested_by], actorId: user.id, title: status === 'approved' ? tx('Deviation approved') : tx('Deviation rejected'), body: note ?? undefined, link: data.po_id ? `/app/orders/${data.po_id}` : '/app/orders/deviations', dedupe: (u) => `dev-${id}-${status}-${u}` });
  revalidatePath('/app/orders/deviations'); if (data?.po_id) revalidatePath(`/app/orders/${data.po_id}`);
  ok(status === 'approved' ? tx('Deviation approved') : tx('Deviation rejected'));
}
