'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { moneyIn, num, str } from '@/lib/form';
import { dbMessage } from '@/lib/accounting';
import { tx } from '@/lib/tx';

const PATH = '/app/accounting/assets';
const fresh = () => [PATH, '/app/accounting/month-end', '/app/accounting', '/app/accounting/entries'].forEach((p) => revalidatePath(p));

export async function saveAsset(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), years = num(f, 'life_years'), cost = moneyIn(f, 'cost'), acquired_on = str(f, 'acquired_on'), opening = moneyIn(f, 'opening_amount') ?? 0;
  if (!str(f, 'name') || !cost || cost <= 0 || !years || years <= 0 || !acquired_on || Number.isNaN(opening)) fail(tx('Name, date, cost and useful life are required.'));
  if (opening > cost!) fail(tx('The depreciation booked before cannot be more than the cost.'));
  const row = {
    name: str(f, 'name'), account_id: str(f, 'account_id'), expense_account_id: str(f, 'expense_account_id'), project_id: str(f, 'project_id'), acquired_on, start_on: `${(str(f, 'start_on') ?? acquired_on!).slice(0, 7)}-01`,
    cost, opening_amount: opening, life_months: Math.round(years! * 12), disposed_on: str(f, 'disposed_on'), note: str(f, 'note'),
  };
  if (row.start_on < `${acquired_on!.slice(0, 7)}-01`) fail(tx('Depreciation cannot start before the purchase month.'));
  if (row.disposed_on && row.disposed_on < acquired_on!) fail(tx('The disposal date cannot be before the purchase.'));
  const { data, error } = id ? await supabase.from('acc_fixed_assets').update(row).eq('id', id).select('id') : await supabase.from('acc_fixed_assets').insert(row).select('id');
  if (error || !data?.length) fail(error ? dbMessage(error, tx('fixed asset card')) : tx('Not allowed: {what}.', { what: tx('fixed asset card') }));
  fresh();
  redirect(PATH);
}
export async function removeAsset(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('acc_fixed_assets').delete().eq('id', str(f, 'id')!).select('id');
  if (error?.code === '23503') fail(tx('Depreciation was booked for this asset; enter a disposal date instead of deleting it.'));
  if (error || !data?.length) fail(error ? dbMessage(error, tx('fixed asset card')) : tx('Not allowed: {what}.', { what: tx('fixed asset card') }));
  fresh();
  redirect(PATH);
}
export async function runDepreciation(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('acc_depreciation_run', { p_period: str(f, 'period')! });
  if (error) fail(dbMessage(error, tx('depreciation')));
  fresh();
  ok(tx('Depreciation is booked.'));
}
export async function undoDepreciation(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('acc_depreciation_undo', { p_run: str(f, 'run')! });
  if (error) fail(dbMessage(error, tx('depreciation')));
  fresh();
  ok(tx('The depreciation was taken back with a reversing entry.'));
}
export async function fromEquipment(f: FormData) {
  const { supabase } = await requireActive();
  const years = num(f, 'life_years'), first = str(f, 'first');
  if (!years || years <= 0 || !first) fail(tx('Enter the first month and the useful life'));
  const { data, error } = await supabase.rpc('acc_assets_from_equipment', { p_first: first!, p_life: Math.round(years! * 12) });
  if (error) fail(dbMessage(error, tx('fixed asset card')));
  fresh();
  ok(tx('{n} cards were made.', { n: Number(data) }));
}
