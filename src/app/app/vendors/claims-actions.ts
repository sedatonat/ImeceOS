'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { moneyIn, str } from '@/lib/form';
import { CLAIM_KINDS } from '@/lib/contract';
import { tx } from '@/lib/tx';

// Vendor claims and offset register (M122, 0097). The database checks the rights and freezes a closed claim.

export async function addVendorClaim(f: FormData) {
  const { supabase, user } = await requireActive();
  const vendor_id = str(f, 'vendor_id'); const kind = str(f, 'kind'); const amount = moneyIn(f, 'amount');
  if (!vendor_id) fail(tx('Select the vendor.'));
  if (!kind || !(CLAIM_KINDS as readonly string[]).includes(kind)) fail(tx('Select the claim type.'));
  if (!amount || amount <= 0) fail(tx('Enter an amount greater than zero.'));
  const { data, error } = await supabase.from('vendor_claims').insert({
    vendor_id, kind, amount, currency: (str(f, 'currency') ?? 'TRY').toUpperCase(), due_date: str(f, 'due_date'), notes: str(f, 'notes'),
    po_id: str(f, 'po_id'), owner: user.id,
  }).select('id').single();
  if (error) fail(error);
  await audit(supabase, user, 'vendor_claim_add', data.id, { vendor_id, kind, amount });
  revalidatePath('/app/vendors/claims');
  ok(tx('Claim recorded.'));
}

export async function setClaimStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!; const status = str(f, 'status')!;
  const notes = str(f, 'notes');
  if (status === 'written_off' && (notes ?? '').length < 5) fail(tx('Write the reason for the write-off (at least 5 characters).'));
  const patch: Record<string, unknown> = { status };
  if (notes) patch.notes = notes;
  const { error } = await supabase.from('vendor_claims').update(patch).eq('id', id);
  if (error) fail(error);
  await audit(supabase, user, `vendor_claim_${status}`, id);
  revalidatePath('/app/vendors/claims');
  ok(tx('Claim updated.'));
}

export async function addReconciliation(f: FormData) {
  const { supabase, user } = await requireActive();
  const vendor_id = str(f, 'vendor_id');
  if (!vendor_id) fail(tx('Select the vendor.'));
  const our = moneyIn(f, 'our_balance'); const theirs = moneyIn(f, 'vendor_balance');
  if (our == null || theirs == null) fail(tx('Enter both balances.'));
  const { data, error } = await supabase.from('vendor_reconciliations').insert({ vendor_id, as_of: str(f, 'as_of') ?? undefined, currency: (str(f, 'currency') ?? 'TRY').toUpperCase(), our_balance: our, vendor_balance: theirs, notes: str(f, 'notes') }).select('id').single();
  if (error) fail(error);
  await audit(supabase, user, 'vendor_reconciliation_add', data.id, { vendor_id });
  revalidatePath('/app/vendors/claims');
  ok(tx('Reconciliation saved.'));
}
