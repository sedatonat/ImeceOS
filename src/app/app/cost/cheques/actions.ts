'use server';
import { revalidatePath } from 'next/cache';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { tx } from '@/lib/tx';

const HOME = '/app/cost/cheques';
const refresh = () => { for (const p of [HOME, '/app/cost/cash-weeks', '/app/cost/payments', '/app/accounting/collections']) revalidatePath(p); };
const at = (id?: string | null) => (id ? `${HOME}?id=${id}` : HOME);
const pays = (f: FormData): unknown[] => { try { const l = JSON.parse(String(f.get('pays') ?? '[]')); return Array.isArray(l) ? l : []; } catch { return []; } };

/** A cheque or note taken from a customer, or given to a supplier. */
export async function newCheque(f: FormData) {
  const { supabase, user } = await requireActive(), out = str(f, 'side') === 'out', amount = moneyIn(f, 'amount');
  const p = { kind: str(f, 'kind') ?? 'cheque', number: str(f, 'number'), bank: str(f, 'bank'), drawer: str(f, 'drawer'), account: str(f, 'account'), currency: str(f, 'currency'), project: str(f, 'project_id'), amount, on: str(f, 'on'), due: str(f, 'due'), same_place: bool(f, 'same_place'), note: str(f, 'note'), ...(out ? { vendor: str(f, 'who') } : { party: str(f, 'who') }) };
  if (!amount || amount < 0) fail(tx('Enter an amount'));
  const { data, error } = await supabase.rpc(out ? 'fin_cheque_give' : 'fin_cheque_take', { p, p_pays: pays(f) });
  if (error) fail(error);
  await audit(supabase, user, out ? 'cheque_given' : 'cheque_taken', String(data), { number: p.number, amount });
  refresh();
  ok(tx('The cheque is recorded; the invoices it pays are closed.'), at(String(data)));
}
/** The next step: to the bank, collected, passed on, came back, paid. */
export async function moveCheque(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, to = str(f, 'to')!;
  const { error } = await supabase.rpc('fin_cheque_move', { p_id: id, p_to: to, p: { on: str(f, 'on'), account: str(f, 'account'), vendor: str(f, 'who'), note: str(f, 'note'), pays: pays(f) } });
  if (error) fail(error);
  await audit(supabase, user, 'cheque_step', id, { to });
  refresh();
  ok(to === 'bounced' || to === 'returned' || to === 'cancelled' ? tx('Recorded. What this cheque had paid is open again.') : tx('Saved'), at(id));
}
export async function undoCheque(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { error } = await supabase.rpc('fin_cheque_undo', { p_id: id });
  if (error) fail(error);
  await audit(supabase, user, 'cheque_step_undone', id, {});
  refresh();
  ok(tx('The last step is taken back.'), at(id));
}
export async function editCheque(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, p = { number: str(f, 'number'), bank: str(f, 'bank'), due: str(f, 'due'), same_place: bool(f, 'same_place'), note: str(f, 'note') };
  await recall(() => supabase.from('fin_cheques').select('bank, note').eq('id', id));
  const { error } = await supabase.rpc('fin_cheque_edit', { p_id: id, p });
  if (error) fail(error);
  await audit(supabase, user, 'cheque_edit', id, p);
  refresh();
  ok(tx('Saved'), at(id));
}
