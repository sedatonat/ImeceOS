'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { moneyIn, str } from '@/lib/form';
import { tx } from '@/lib/tx';

/** Add or change a shipment exception. The database checks the right (logistics.shipment_exceptions.change) and the wall. */
export async function saveException(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const shipment_id = str(f, 'shipment_id'), po_id = str(f, 'po_id');
  if (!shipment_id && !po_id) fail(tx('Choose a shipment or an order.'));
  const row = {
    shipment_id, po_id, exc_type: str(f, 'exc_type') ?? 'other', title: str(f, 'title'), cause: str(f, 'cause'), owner: str(f, 'owner'),
    action: str(f, 'action'), due_date: str(f, 'due_date'), status: str(f, 'status') === 'closed' ? 'closed' : 'open',
    cost_impact: moneyIn(f, 'cost_impact') || null, currency: str(f, 'currency'),
  };
  const { data, error } = id ? await supabase.from('lg_shipment_exceptions').update(row).eq('id', id).select('id').single() : await supabase.from('lg_shipment_exceptions').insert(row).select('id').single();
  if (error) fail(error.message);
  revalidatePath('/app/shipments/exceptions');
  if (shipment_id) revalidatePath(`/app/shipments/${shipment_id}`);
  const back = str(f, 'back');
  redirect(back && back.startsWith('/app/') ? back : `/app/shipments/exceptions?id=${data!.id}`);
}
