'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str } from '@/lib/form';
import { fail, withOk } from '@/lib/fail';
import { tx } from '@/lib/tx';

/** Vendor acknowledgement of an approved order (0095): date and the vendor's reference. Logged in po_change_log. */
export async function savePoAck(f: FormData) {
  await withOk(async () => {
    const { supabase } = await requireActive();
    const id = str(f, 'id')!;
    const { error } = await supabase.from('po').update({ vendor_ack_at: str(f, 'vendor_ack_at'), vendor_ack_ref: str(f, 'vendor_ack_ref') }).eq('id', id);
    if (error) fail(error.message);
    revalidatePath(`/app/orders/${id}`);
  }, tx('Vendor acknowledgement saved.'));
}
