'use server';
import { revalidatePath } from 'next/cache';
import { fail, ok } from '@/lib/fail';
import { moneyIn, str } from '@/lib/form';
import { notNumber } from '@/lib/number';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const again = () => { revalidatePath('/app/procurement/returns'); };
const paid = (f: FormData, k: string) => { const v = moneyIn(f, k); if (str(f, k) && v === null) fail(notNumber(str(f, k))); return v; };

/** Only the boxes that stood on the form are written. */
export async function saveReturn(f: FormData) {
  const { supabase } = await requireActive(), p: Record<string, unknown> = {};
  for (const k of ['credit_by', 'again', 'again_by', 'note', 'short_why']) if (f.has(k)) p[k] = str(f, k) ?? '';
  const { error } = await supabase.rpc('po_return_save', { p_doc: str(f, 'doc'), p });
  if (error) fail(error);
  again();
}
export async function askReturn(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('po_return_save', { p_doc: str(f, 'doc'), p: { asked: true } });
  if (error) fail(error);
  again();
}
/** The credit note goes among the invoices with a minus and takes their approval. */
export async function creditReturn(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('po_return_credit', { p_doc: str(f, 'doc'), p: { no: str(f, 'no'), on: str(f, 'on'), net: paid(f, 'net'), vat: paid(f, 'vat') ?? 0 } });
  if (error) fail(error);
  again(); revalidatePath('/app/cost/invoices');
  ok(tx('The credit note stands among the invoices and waits for approval.'));
}
export async function uncreditReturn(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('po_return_uncredit', { p_doc: str(f, 'doc') });
  if (error) fail(error);
  again(); revalidatePath('/app/cost/invoices');
}
export async function settleReturn(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('po_return_settle', { p_doc: str(f, 'doc'), p_how: str(f, 'how'), p_invoice: str(f, 'invoice'), p_on: str(f, 'on') });
  if (error) fail(error);
  again(); revalidatePath('/app/cost/payments');
}
