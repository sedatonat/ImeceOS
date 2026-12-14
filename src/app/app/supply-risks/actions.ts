'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { tx } from '@/lib/tx';

/** Add or change a supply risk. The database checks the right (procurement.supply_risks.change) and the organisation wall. */
export async function saveSupplyRisk(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const p = num(f, 'probability'), i = num(f, 'impact');
  if (!p || !i) fail(tx('Probability and impact (1–5) are required.'));
  const row = {
    title: str(f, 'title'), project_id: str(f, 'project_id') || null, schedule_id: str(f, 'schedule_id') || null, po_id: str(f, 'po_id') || null,
    vendor_id: str(f, 'vendor_id') || null, item: str(f, 'item'), category: str(f, 'category') ?? 'other', probability: p, impact: i,
    response: str(f, 'response') ?? 'treat', owner: str(f, 'owner') || null, action: str(f, 'action'), review_due: str(f, 'review_due') || null,
    status: str(f, 'status') === 'closed' ? 'closed' : 'open', residual_probability: num(f, 'residual_probability') || null, residual_impact: num(f, 'residual_impact') || null,
  };
  const { data, error } = id ? await supabase.from('supply_risks').update(row).eq('id', id).select('id').single() : await supabase.from('supply_risks').insert(row).select('id').single();
  if (error) fail(error.message);
  revalidatePath('/app/supply-risks');
  redirect(`/app/supply-risks?id=${data!.id}`);
}
