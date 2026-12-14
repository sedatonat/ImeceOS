'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str } from '@/lib/form';
import { DELAY_CAUSE_KEYS } from '@/lib/delaycause';

/** Set (or clear) the delay cause of a late PO line. The database checks procurement.po_delay_causes.change. */
export async function setDelayCause(f: FormData) {
  const { supabase } = await requireActive();
  const line = str(f, 'po_line_id')!, cause = str(f, 'cause');
  if (!cause) {
    const { error } = await supabase.from('po_delay_causes').delete().eq('po_line_id', line);
    if (error) fail(error.message);
  } else {
    if (!(DELAY_CAUSE_KEYS as readonly string[]).includes(cause)) fail('cause');
    const { error } = await supabase.from('po_delay_causes').upsert({ po_line_id: line, po_id: str(f, 'po_id'), cause, note: str(f, 'note') }, { onConflict: 'po_line_id' });
    if (error) fail(error.message);
  }
  const v = str(f, 'vendor_id');
  if (v) revalidatePath(`/app/vendors/${v}`);
}
