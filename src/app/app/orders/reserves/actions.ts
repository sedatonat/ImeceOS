'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { tx } from '@/lib/tx';

export async function addReserve(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('po_reserves').insert({
    project_id: str(f, 'project_id'), description: str(f, 'description'), buyer: str(f, 'buyer'), vendor_id: str(f, 'vendor_id'), stock_code: str(f, 'stock_code'),
    qty: num(f, 'qty'), received_qty: num(f, 'received_qty') ?? 0, withdrawn_qty: num(f, 'withdrawn_qty') ?? 0, unit: str(f, 'unit') ?? 'EA',
  });
  if (error) fail(error.message);
  revalidatePath('/app/orders/reserves');
  ok(tx('Reserve recorded.'));
}

export async function attachReserves(f: FormData) {
  const { supabase, user } = await requireActive();
  const ids = f.getAll('reserve').map(String).filter(Boolean), po_id = str(f, 'po_id');
  if (!ids.length || !po_id) fail(tx('Select at least one reserve and an order.'));
  const { data, error } = await supabase.from('po_reserves').update({ po_id }).in('id', ids).is('po_id', null).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('The record was not saved: you may not have permission.'));
  await audit(supabase, user, 'attach_reserves', po_id!, { count: data.length });
  revalidatePath('/app/orders/reserves');
  ok(tx('{n} reserves attached.', { n: data.length }));
}
