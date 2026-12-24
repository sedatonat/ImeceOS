'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { num, str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HOME = '/app/wms/surplus';
const refresh = () => { for (const p of [HOME, '/app/warehouse/project-transfers']) revalidatePath(p); };

/** Asks another site for material that would otherwise be bought. */
export async function askSite(f: FormData) {
  const { supabase, user } = await requireActive(), [from, warehouse] = (str(f, 'place') ?? '|').split('|'), qty = num(f, 'qty');
  if (!qty || qty < 0) fail(tx('Enter a quantity.'));
  const { data, error } = await supabase.rpc('wh_ask', { p: { line: str(f, 'line'), from, warehouse, qty, needed_on: str(f, 'needed_on'), note: str(f, 'note') } });
  if (error) fail(error);
  await audit(supabase, user, 'wh_ask', String(data), { qty });
  refresh();
  ok(tx('The warehouse of that site has been asked. Its answer appears in the third tab.'), `${HOME}?v=asks`);
}
export async function answerAsk(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, yes = str(f, 'yes') === '1';
  const { error } = await supabase.rpc('wh_ask_answer', { p_id: id, p_yes: yes, p_qty: num(f, 'qty'), p_on: str(f, 'on'), p_note: str(f, 'note') });
  if (error) fail(error);
  await audit(supabase, user, yes ? 'wh_ask_yes' : 'wh_ask_no', id, {});
  refresh();
  ok(yes ? tx('Saved. When the goods leave, press "It leaves now".') : tx('Saved; the other site has been told.'), `${HOME}?v=asks&id=${id}`);
}
/** The goods leave: a transfer between the projects is written, the other site takes it in. */
export async function sendAsk(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { data, error } = await supabase.rpc('wh_ask_send', { p_id: id, p_on: str(f, 'on') });
  if (error) fail(error);
  await audit(supabase, user, 'wh_ask_send', id, { transfer: data });
  refresh();
  ok(tx('Transfer {n} is written; the other site takes it in when it arrives.', { n: String(data) }), `${HOME}?v=asks&id=${id}`);
}
export async function cancelAsk(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { error } = await supabase.rpc('wh_ask_cancel', { p_id: id });
  if (error) fail(error);
  await audit(supabase, user, 'wh_ask_cancel', id, {});
  refresh();
  ok(tx('The request is taken back.'), `${HOME}?v=asks`);
}
