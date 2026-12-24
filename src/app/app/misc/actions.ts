'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str, num } from '@/lib/form';
import { fail } from '@/lib/fail';
import { todayIst } from '@/lib/day';

export async function saveRate(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('exchange_rates').upsert({ rate_date: str(f, 'rate_date') ?? todayIst(), currency: str(f, 'currency')!.toUpperCase(), rate_try: num(f, 'rate_try') }, { onConflict: 'rate_date,currency' });
  if (error) fail(error.message);
  revalidatePath('/app/misc/rates');
}
export async function saveCostCode(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('cost_codes').upsert({ code: str(f, 'code'), name: str(f, 'name'), wps_code: str(f, 'wps_code') });
  if (error) fail(error.message);
  revalidatePath('/app/misc/cost');
}
/** Description and BLIO 1-3 of a cost code. A chosen BLIO is also linked, so it works on requisition lines. */
export async function saveCostBlio(f: FormData) {
  const { supabase } = await requireActive();
  const c = str(f, 'code')!;
  const blios = [str(f, 'blio_1'), str(f, 'blio_2'), str(f, 'blio_3')];
  const { error } = await supabase.from('cost_codes').update({ name: str(f, 'name'), blio_1: blios[0], blio_2: blios[1], blio_3: blios[2] }).eq('code', c);
  if (error) fail(error.message);
  const links = Array.from(new Set(blios.filter(Boolean))).map((b) => ({ budget_code: b, cost_code: c }));
  if (links.length) {
    const { error: le } = await supabase.from('budget_cost_codes').upsert(links, { ignoreDuplicates: true });
    if (le) fail(le.message);
  }
  revalidatePath('/app/misc/cost');
}
export async function saveBudgetItem(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('budget_items').upsert({ code: str(f, 'code'), name: str(f, 'name'), project_id: str(f, 'project_id') });
  if (error) fail(error.message);
  revalidatePath('/app/misc/cost');
}
export async function toggleBudgetCost(f: FormData) {
  const { supabase } = await requireActive();
  const b = str(f, 'budget_code')!, c = str(f, 'cost_code')!;
  if (str(f, 'on') === '1') await supabase.from('budget_cost_codes').insert({ budget_code: b, cost_code: c });
  else await supabase.from('budget_cost_codes').delete().eq('budget_code', b).eq('cost_code', c);
  revalidatePath('/app/misc/cost');
}
export async function rateVendor(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('vendor_ratings').insert({ vendor_id: str(f, 'vendor_id'), score: num(f, 'score'), comment: str(f, 'comment') });
  if (error) fail(error.message);
  revalidatePath('/app/misc/rating');
}
export async function saveWpsNode(f: FormData) {
  const { supabase } = await requireActive();
  const code = str(f, 'code')!;
  const { error } = await supabase.from('wps_nodes').upsert({ code, name: str(f, 'name'), parent_code: str(f, 'parent_code') ?? (code.includes('.') ? code.split('.').slice(0, -1).join('.') : null) }, { onConflict: 'code' });
  if (error) fail(error.message);
  revalidatePath('/app/wps');
}
