'use server';
import { revalidatePath } from 'next/cache';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { tx } from '@/lib/tx';

const HOME = '/app/equipment/rental-invoices';
const refresh = () => { revalidatePath(HOME); revalidatePath('/app/cost/invoices', 'layout'); revalidatePath('/app/vendors/claims'); };
const at = (f: FormData, id?: string | null) => `${HOME}?${new URLSearchParams(Object.entries({ m: str(f, 'period'), id }).filter(([, v]) => v) as [string, string][])}`;

export async function saveBill(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id');
  let lines: unknown[] = [];
  try { const l = JSON.parse(String(f.get('lines') ?? '[]')); if (Array.isArray(l)) lines = l; } catch { /* no lines: the database says so */ }
  const p = { id, vendor: str(f, 'vendor_id'), period: str(f, 'period'), invoice_no: str(f, 'invoice_no'), invoice_date: str(f, 'invoice_date'), received_on: str(f, 'received_on'), due_date: str(f, 'due_date'), vat_pct: num(f, 'vat_pct') ?? 20, note: str(f, 'note'), lines };
  if (!p.vendor) fail(tx('Choose the firm.'));
  if (id) await recall(() => supabase.from('eq_rental_bills').select('note, eq_rental_bill_lines(reason)').eq('id', id));
  const { data, error } = await supabase.rpc('eq_rental_bill_save', { p });
  if (error) fail(error.message);
  await audit(supabase, user, id ? 'eq_rental_bill_change' : 'eq_rental_bill_new', String(data), { no: p.invoice_no, period: p.period });
  refresh();
  ok(tx('Saved. Now compare the lines and decide.'), at(f, String(data)));
}
/** Right, or an objection to what is above our own count. */
export async function decideBill(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { data, error } = await supabase.rpc('eq_rental_decide', { p_bill: id, p_expect: Number(str(f, 'expect') ?? 0) });
  if (error) fail(error.message);
  await audit(supabase, user, 'eq_rental_bill_decide', id, { result: data, amount: str(f, 'expect') });
  refresh();
  ok(data === 'objected' ? tx('The objection is recorded. Send the text to the firm today.') : tx('The invoice goes on to payment approval.'), at(f, id));
}
export async function reopenBill(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { error } = await supabase.rpc('eq_rental_reopen', { p_bill: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'eq_rental_bill_reopen', id, {});
  refresh();
  ok(tx('The invoice is open again.'), at(f, id));
}
export async function dropBill(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { error } = await supabase.rpc('eq_rental_bill_drop', { p_bill: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'eq_rental_bill_delete', id, {});
  refresh();
  ok(tx('The invoice is deleted.'), at(f));
}
