'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { dbMessage } from '@/lib/db-message';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HOME = '/app/procurement/closing';
const refresh = () => { for (const p of [HOME, '/app/orders', '/app/expediting']) revalidatePath(p); };

/** Closes the chosen orders. An order that something still holds open stays, with its reason. */
export async function closeMany(f: FormData) {
  const { supabase, user } = await requireActive(), ids = f.getAll('order').map(String).filter(Boolean);
  if (!ids.length) fail(tx('Choose at least one order.'));
  const { data, error } = await supabase.rpc('po_close_many', { p_ids: ids });
  if (error) fail(error);
  const r = data as { closed: number; kept: { number: string; why: string[] }[] };
  await audit(supabase, user, 'po_close_many', String(r.closed), { closed: r.closed, kept: r.kept.length });
  refresh();
  if (!r.closed && r.kept.length) fail(tx('No order was closed. {o}: {w}', { o: r.kept[0].number, w: r.kept[0].why.map(dbMessage).join('; ') }));
  ok(r.kept.length ? tx('{n} orders are closed; {k} stay open. The first is {o}: {w}', { n: r.closed, k: r.kept.length, o: r.kept[0].number, w: r.kept[0].why.map(dbMessage).join('; ') }) : tx('{n} orders are closed.', { n: r.closed }), HOME);
}
/** The rest will not come: the order is lowered to what came and closed. */
export async function closeShort(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, reason = str(f, 'reason');
  if (!reason) fail(tx('Choose why the rest will not come.'));
  const { error } = await supabase.rpc('po_close_short', { p_po: id, p_reason: reason, p_note: str(f, 'note') });
  if (error) fail(error);
  await audit(supabase, user, 'po_close_short', id, { reason });
  refresh();
  ok(tx('The rest is cancelled and the order is closed. The old quantities stay readable as a revision.'), str(f, 'back') ?? HOME);
}
/** What the supplier said, with the day to look again. */
export async function followUp(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id')!, body = str(f, 'body');
  if (!body) fail(tx('Write what the supplier said.'));
  const { error } = await supabase.from('expediting_log').insert({ po_id: id, kind: 'note', body, next_action_date: str(f, 'next_on') });
  if (error) fail(error);
  refresh();
  ok(tx('Saved'), str(f, 'back') ?? HOME);
}
