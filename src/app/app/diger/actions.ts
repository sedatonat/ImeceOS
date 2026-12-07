'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str, num } from '@/lib/form';
import { fail } from '@/lib/fail';

export async function saveRate(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('exchange_rates').upsert({ rate_date: str(f, 'rate_date') ?? new Date().toISOString().slice(0, 10), currency: str(f, 'currency')!.toUpperCase(), rate_try: num(f, 'rate_try') }, { onConflict: 'rate_date,currency' });
  if (error) fail(error.message);
  revalidatePath('/app/diger/kurlar');
}
export async function saveCostCode(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('cost_codes').upsert({ code: str(f, 'code'), name: str(f, 'name'), wps_code: str(f, 'wps_code') });
  if (error) fail(error.message);
  revalidatePath('/app/diger/maliyet');
}
export async function saveBudgetItem(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('budget_items').upsert({ code: str(f, 'code'), name: str(f, 'name'), project_id: str(f, 'project_id') });
  if (error) fail(error.message);
  revalidatePath('/app/diger/maliyet');
}
export async function toggleBudgetCost(f: FormData) {
  const { supabase } = await requireActive();
  const b = str(f, 'budget_code')!, c = str(f, 'cost_code')!;
  if (str(f, 'on') === '1') await supabase.from('budget_cost_codes').insert({ budget_code: b, cost_code: c });
  else await supabase.from('budget_cost_codes').delete().eq('budget_code', b).eq('cost_code', c);
  revalidatePath('/app/diger/maliyet');
}
export async function rateVendor(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('vendor_ratings').insert({ vendor_id: str(f, 'vendor_id'), score: num(f, 'score'), comment: str(f, 'comment') });
  if (error) fail(error.message);
  revalidatePath('/app/diger/puan');
}
export async function saveWpsNode(f: FormData) {
  const { supabase } = await requireActive();
  const code = str(f, 'code')!;
  const { error } = await supabase.from('wps_nodes').upsert({ code, name: str(f, 'name'), parent_code: str(f, 'parent_code') ?? (code.includes('.') ? code.split('.').slice(0, -1).join('.') : null) }, { onConflict: 'code' });
  if (error) fail(error.message);
  revalidatePath('/app/wps');
}
