'use server';
import { revalidatePath } from 'next/cache';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HERE = '/app/supply-chain/together';

/** One price request with the ticked lines of several sites. Each site still gets its own order. */
export async function askTogether(f: FormData) {
  const { supabase } = await requireActive(), lines = f.getAll('line').map(String).filter(Boolean);
  if (!lines.length) fail(tx('Tick at least one line.'));
  await recall(() => supabase.from('mr_lines').select('id, description').in('id', lines));      // the title starts with the name of the material
  const { data, error } = await supabase.rpc('rfq_from_lines', { p_lines: lines, p_title: str(f, 'title'), p_due: str(f, 'due') });
  if (error) fail(error);
  revalidatePath(HERE); revalidatePath('/app/rfq');
  ok(tx('The price request is open. Invite the suppliers now.'), `/app/rfq/${data}`);
}
/** Not together this time: the material stays off the list until the day. */
export async function skipTogether(f: FormData) {
  const { supabase } = await requireActive(), why = str(f, 'why'), until = str(f, 'until');
  if (!why || !until) fail(tx('Write why, and until when.'));
  const { error } = await supabase.from('rfq_skips').upsert({ stock_code: str(f, 'code'), why, until }, { onConflict: 'org_id,stock_code' });
  if (error) fail(error);
  revalidatePath(HERE);
}
export async function unskipTogether(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('rfq_skips').delete().eq('stock_code', str(f, 'code'));
  if (error) fail(error);
  revalidatePath(HERE);
}
