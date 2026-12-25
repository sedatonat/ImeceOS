'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { moneyIn, num, str } from '@/lib/form';
import { fail } from '@/lib/fail';
import { tx } from '@/lib/tx';

const why = (m: string) => (/row-level security/.test(m) ? tx('You do not have permission for this.') : /check constraint/.test(m) ? tx('For a lost job enter the reason; probability must be 0–100.') : m);

export async function saveTender(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row = { title: str(f, 'title'), client: str(f, 'client'), contact: str(f, 'contact'), stage: str(f, 'stage') ?? 'lead', amount: moneyIn(f, 'amount'), currency: str(f, 'currency') ?? 'TRY', probability: Math.round(num(f, 'probability') ?? 50), due_date: str(f, 'due_date'), note: str(f, 'note'), lost_reason: str(f, 'lost_reason') };
  if (!row.title || !row.client) fail(tx('Job name and client are required.'));
  const r = id ? await supabase.from('crm_tenders').update(row).eq('id', id).select('id') : await supabase.from('crm_tenders').insert(row).select('id');
  if (r.error) fail(why(r.error.message));
  if (!r.data?.length) fail(tx('You do not have permission for this.'));
  revalidatePath('/app/cost/opportunities');
  redirect('/app/cost/opportunities');
}
