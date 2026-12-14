'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { tx } from '@/lib/tx';

/** Quality fields of a requisition line (0097): standard, sample, acceptance test. Only while the requisition is a draft. */
export async function saveLineQuality(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!; const mr_id = str(f, 'mr_id')!;
  const { data: mr } = await supabase.from('mr').select('status').eq('id', mr_id).single();
  if (mr?.status !== 'draft') fail(tx('Lines can only be changed on a draft requisition. Open a revision for an approved one.'));
  const { error } = await supabase.from('mr_lines').update({ standard_ref: str(f, 'standard_ref'), sample_required: f.get('sample_required') === 'on', acceptance_test: str(f, 'acceptance_test') }).eq('id', id);
  if (error) fail(error);
  revalidatePath(`/app/requisitions/${mr_id}`);
  ok(tx('Quality details saved.'));
}

/** The requisition originator accepts or rejects the critical items of a goods receipt (the receipt cannot be approved before). */
export async function decideReceiptAcceptance(f: FormData) {
  const { supabase, user } = await requireActive();
  const doc_id = str(f, 'doc_id')!; const mr_id = str(f, 'mr_id')!;
  const decision = str(f, 'decision');
  if (decision !== 'accepted' && decision !== 'rejected') fail(tx('Select a decision.'));
  const note = str(f, 'note');
  if (decision === 'rejected' && (note ?? '').length < 5) fail(tx('Write the reason for rejecting (at least 5 characters).'));
  const { error } = await supabase.from('mr_receipt_acceptance').upsert({ doc_id, mr_id, decision, note }, { onConflict: 'doc_id,mr_id' });
  if (error) fail(error);
  await audit(supabase, user, `receipt_${decision}`, doc_id, { mr_id });
  revalidatePath(`/app/requisitions/${mr_id}`);
  ok(decision === 'accepted' ? tx('Receipt items accepted.') : tx('Receipt items rejected.'));
}
