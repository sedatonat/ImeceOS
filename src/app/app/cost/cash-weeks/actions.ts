'use server';
import { revalidatePath } from 'next/cache';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { moneyIn, num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { tx } from '@/lib/tx';

const HOME = '/app/cost/cash-weeks';
const back = (f: FormData) => { const b = str(f, 'back'); return b?.startsWith(HOME) ? b : HOME; };
const refresh = () => { revalidatePath(HOME); revalidatePath('/app/cost/payments'); };

/** Another day for one line of the forecast, a hold, or back to its own day. The record behind it is not changed. */
export async function moveItem(f: FormData) {
  const { supabase, user } = await requireActive(), item = str(f, 'item')!, how = str(f, 'how'), on = how === 'move' ? str(f, 'on') : null;
  if (how === 'move' && !on) fail(tx('Choose the new day.'));
  await recall(() => supabase.from('fin_cash_dates').select('note').eq('item', item));
  const { error } = await supabase.rpc('fin_cash_move', { p_item: item, p_on: on, p_hold: how === 'hold', p_note: str(f, 'note') });
  if (error) fail(error.message);
  await audit(supabase, user, 'cash_item_move', item, { how, on });
  refresh();
  ok(how === 'hold' ? tx('Held: it stays out of the weeks until you release it.') : how === 'own' ? tx('Back on its own day.') : tx('Moved. The weeks are counted again.'), back(f));
}
/** What the bank shows today, and the least the company wants to keep. */
export async function saveBalances(f: FormData) {
  const { supabase, user } = await requireActive(), on = str(f, 'on');
  const counts = [...f.keys()].filter((k) => k.startsWith('bal:')).map((k) => ({ cash_account_id: k.slice(4), on_date: on, amount: moneyIn(f, k) })).filter((c) => c.amount !== null);
  const floors = [...f.keys()].filter((k) => k.startsWith('floor:')).map((k) => ({ currency: k.slice(6), amount: moneyIn(f, k) }));
  if (floors.some((x) => (x.amount ?? 0) < 0)) fail(tx('The amount cannot be below zero.'));
  if (counts.length) { const { error } = await supabase.from('fin_cash_counts').upsert(counts, { onConflict: 'cash_account_id,on_date' }); if (error) fail(error.message); }
  const keep = floors.filter((x) => x.amount !== null), gone = floors.filter((x) => x.amount === null).map((x) => x.currency);
  if (keep.length) { const { error } = await supabase.from('fin_cash_floors').upsert(keep, { onConflict: 'org_id,currency' }); if (error) fail(error.message); }
  if (gone.length) { const { error } = await supabase.from('fin_cash_floors').delete().in('currency', gone); if (error) fail(error.message); }
  await audit(supabase, user, 'cash_balances', on ?? '', { counts: counts.length, floors: keep });
  refresh();
  ok(tx('Saved'), back(f));
}
export async function addLine(f: FormData) {
  const { supabase, user } = await requireActive(), amount = moneyIn(f, 'amount'), every = str(f, 'every') ?? 'once';
  if (!amount || amount < 0) fail(tx('Enter an amount'));
  const row = { name: str(f, 'name'), project_id: str(f, 'project_id'), currency: str(f, 'currency') ?? 'TRY', amount: str(f, 'way') === 'in' ? amount : -amount!, first_on: str(f, 'first_on'), every, until: every === 'once' ? null : str(f, 'until'), sure: str(f, 'sure') ?? 'known' };
  const { data, error } = await supabase.from('fin_cash_lines').insert(row).select('id').single();
  if (error) fail(error.message);
  await audit(supabase, user, 'cash_line_new', data!.id, row);
  refresh();
  ok(tx('The line is in the weeks.'), back(f));
}
export async function dropLine(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { error } = await supabase.from('fin_cash_lines').delete().eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, 'cash_line_delete', id, {});
  refresh();
  ok(tx('The line is deleted.'), back(f));
}
/** The salaries of an approved month are paid (also from the payroll page). */
export async function paySalaries(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'run')!, on = str(f, 'how') === 'undo' ? null : str(f, 'on');
  if (str(f, 'how') !== 'undo' && !on) fail(tx('Choose the day.'));
  const { error } = await supabase.rpc('pr_run_pay', { p_run: id, p_on: on, p_account: on ? str(f, 'account') : null });
  if (error) fail(error.message);
  await audit(supabase, user, on ? 'payroll_paid' : 'payroll_payment_undone', id, { on });
  refresh(); revalidatePath('/app/payroll', 'layout');
  const b = str(f, 'back');
  ok(on ? tx('The salaries are recorded as paid.') : tx('The payment is taken back.'), b?.startsWith('/app/payroll') ? b : back(f));
}
