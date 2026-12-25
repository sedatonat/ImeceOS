'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { moneyIn, str } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { orgPath } from '@/lib/storage-path';
import { expenseAsked, expenseDecided } from '../../hr/notices';
import { tx } from '@/lib/tx';

const refresh = () => revalidatePath('/app', 'layout');
const MAX = 10 * 1024 * 1024; // receipt photo 10 MB max (server action limit 12 MB)

export async function addExpense(f: FormData) {
  const { supabase, user } = await requireActive();
  const spent_on = str(f, 'spent_on'), description = str(f, 'description'), amount = moneyIn(f, 'amount');
  if (!spent_on || !description || !amount) fail(tx('Date, description and amount are required.'));
  const file = f.get('receipt');
  const receipt = file instanceof File && file.size > 0 ? file : null;
  if (receipt && receipt.size > MAX) fail(tx('The receipt file is larger than 10 MB. Take the photo at a lower resolution or shrink the PDF.'));
  if (receipt && !/^(image\/|application\/pdf$)/.test(receipt.type || '')) fail(tx('Upload a photo (JPG, PNG, HEIC) or PDF as the receipt.'));
  const { data, error } = await supabase.from('exp_claims').insert({ spent_on, description, amount, currency: str(f, 'currency') ?? 'TRY', category: str(f, 'category') ?? 'other', project_id: str(f, 'project_id') }).select('id').single();
  if (error) fail(error);
  // Receipt: shared attachment store and `attachments` table (same path as NCR / document attachments: <org>/exp_claim/<id>/…).
  let note = '';
  if (receipt) {
    try {
      const path = await orgPath(supabase, `exp_claim/${data.id}/${Date.now()}-${receipt.name.replace(/[^\w.\-]+/g, '_')}`);
      const up = await supabase.storage.from('attachments').upload(path, receipt, { contentType: receipt.type || 'application/octet-stream' });
      if (up.error) throw up.error;
      const { error: ae } = await supabase.from('attachments').insert({ doc_type: 'exp_claim', doc_id: data.id, category: 'receipt', file_name: receipt.name, storage_path: path, size_bytes: receipt.size, uploaded_by: user.id });
      if (ae) throw ae;
      note = tx(' Receipt attached.');
    } catch {
      note = tx(' However the receipt could not be uploaded; retry with "Attach receipt" on the line.');
    }
  }
  await expenseAsked(supabase, user.id, { id: data.id, description: description!, amount: amount!, currency: str(f, 'currency') ?? 'TRY' }, user.email ?? '');
  refresh();
  ok(tx('Expense sent for approval.{note}', { note }));
}

/** Adds a receipt later to a recorded (pending) expense. */
export async function addReceipt(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const file = f.get('receipt');
  if (!(file instanceof File) || !file.size) fail(tx('Select a receipt photo or PDF.'));
  if (file.size > MAX) fail(tx('The receipt file is larger than 10 MB.'));
  const { data: c } = await supabase.from('exp_claims').select('id, requested_by').eq('id', id).maybeSingle();
  if (!c || c.requested_by !== user.id) fail(tx('You can only attach receipts to your own expenses.'));
  const path = await orgPath(supabase, `exp_claim/${id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
  const up = await supabase.storage.from('attachments').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (up.error) fail(up.error);
  const { error } = await supabase.from('attachments').insert({ doc_type: 'exp_claim', doc_id: id, category: 'receipt', file_name: file.name, storage_path: path, size_bytes: file.size, uploaded_by: user.id });
  if (error) fail(error);
  refresh();
  ok(tx('Receipt attached.'));
}

export async function decideExpense(f: FormData) {
  const { supabase, user } = await requireActive();
  const status = str(f, 'status');
  const r = await supabase.from('exp_claims').update({ status }).eq('id', str(f, 'id')!).select('id, status, description, amount, currency, requested_by');
  if (r.error) fail(r.error);
  if (!r.data?.length) fail(tx('You do not have permission for this (you cannot approve your own expense).'));
  if (status === 'approved' || status === 'rejected') await expenseDecided(supabase, user.id, r.data[0] as any);
  refresh();
  ok(status === 'approved' ? tx('Expense approved; moved to the payables list.') : status === 'paid' ? tx('Marked as paid.') : status === 'rejected' ? tx('Expense rejected.') : tx('Saved.'));
}

export async function withdrawExpense(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data: files } = await supabase.from('attachments').select('id, storage_path').eq('doc_type', 'exp_claim').eq('doc_id', id);
  const r = await supabase.from('exp_claims').delete().eq('id', id).select('id');
  if (r.error) fail(r.error);
  if (!r.data?.length) fail(tx('You can only withdraw your own pending request.'));
  // The receipt of a withdrawn expense is deleted too (no orphan files).
  if (files?.length) {
    await supabase.storage.from('attachments').remove(files.map((x) => x.storage_path));
    await supabase.from('attachments').delete().in('id', files.map((x) => x.id));
  }
  refresh();
  ok(tx('Expense request withdrawn.'));
}
