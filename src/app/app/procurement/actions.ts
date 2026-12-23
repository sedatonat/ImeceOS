'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { audit } from '@/lib/audit';
import { humanError } from '@/lib/fail';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { saveAwards } from '../rfq/actions';

/** Hands requisition lines to another buyer. The database allows only holders of procurement.mr.change; every change stays in the line history. */
export async function assignBuyer(lineIds: string[], buyerId: string): Promise<{ done: number; error?: string }> {
  const { supabase, user } = await requireActive();
  const ids = [...new Set(lineIds)].slice(0, 500);
  const { data: buyer } = await supabase.from('profiles').select('id').eq('id', buyerId).maybeSingle();
  if (!ids.length || !buyer) return { done: 0, error: tx('Choose a buyer.') };
  let done = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('mr_lines').update({ buyer: buyerId }).in('id', ids.slice(i, i + 100)).select('id');
    if (error) return { done, error: humanError(error) };
    done += data?.length ?? 0;
  }
  await audit(supabase, user, 'assign_buyer', buyerId, { lines: done });
  revalidatePath('/app/procurement', 'layout');
  return done === ids.length ? { done } : { done, error: tx('Some lines could not be handed over.') };
}

/** Saves the award of the comparison page with the rules of the RFQ screen, then opens its award tab, where the order is created. */
export async function awardQuotes(f: FormData) {
  await saveAwards(f);
  redirect(`/app/rfq/${String(f.get('rfq_id'))}?sekme=odul`);
}
