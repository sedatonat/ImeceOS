'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { addDays } from '@/lib/claims';
import { todayIst } from '@/lib/day';
import { fail, ok } from '@/lib/fail';
import { between, str } from '@/lib/form';
import { loadCrews } from '@/lib/reads-server';
import { recall } from '@/lib/recall';
import { tx } from '@/lib/tx';

const AT = '/app/dcc/read', back = (f: FormData, d = AT) => { const b = str(f, 'back'); return b?.startsWith('/app/dcc/') ? b : d; };
const fresh = () => { revalidatePath(AT); revalidatePath('/app/dcc/documents', 'layout'); };

/** Who has to read a document. Whoever is new on the list is asked at once. */
export async function saveReaders(f: FormData) {
  const { supabase } = await requireActive(), document = str(f, 'document'), users = f.getAll('user').map(String), crews = f.getAll('crew').map(String), days = between(f, 'days', tx('Days to read it'), 1, 90);
  if (!users.length && !crews.length) fail(tx('Tick at least one person or crew.'));
  await recall(() => supabase.from('dc_read_rules').select('note, crews').eq('document_id', document!).maybeSingle(), () => loadCrews(supabase, str(f, 'project')!, addDays(todayIst(), -30)));
  const { data, error } = await supabase.rpc('dc_read_save', { p: { document, users, crews, days, note: str(f, 'note') } });
  if (error) fail(error.message);
  fresh(); ok(data ? tx('Saved. {n} new requests went out.', { n: data }) : tx('Saved. Nobody new had to be asked.'), back(f));
}
export async function dropReaders(f: FormData) {
  const { supabase } = await requireActive(), { error } = await supabase.rpc('dc_read_save', { p: { document: str(f, 'document'), users: [], crews: [] } });
  if (error) fail(error.message);
  fresh(); ok(tx('Nobody has to read this document any more.'), AT);
}
/** "I have read and understood it": only for oneself, and only after the document was opened. */
export async function confirmRead(f: FormData) {
  const { supabase } = await requireActive(), { error } = await supabase.rpc('dc_read_ok', { p_id: str(f, 'id') });
  if (error) fail(error.message);
  fresh(); ok(tx('Thank you, your confirmation is written down.'), back(f));
}
/** A list that a crew signed on paper; without a number of people the entry is taken back. */
export async function saveCrewList(f: FormData) {
  const { supabase } = await requireActive(), undo = !!str(f, 'undo'), people = undo ? null : between(f, 'people', tx('People who signed'), 1, 2000);
  if (!undo && people === null) fail(tx('Enter how many people signed.'));
  const { error } = await supabase.rpc('dc_read_crew', { p_id: str(f, 'id'), p_people: people, p_on: undo ? null : str(f, 'on'), p_note: undo ? null : str(f, 'note') });
  if (error) fail(error.message);
  fresh(); ok(undo ? tx('The signed list was taken back.') : tx('The signed list is entered.'), back(f));
}
export async function remindReaders(f: FormData) {
  const { supabase } = await requireActive(), { data, error } = await supabase.rpc('dc_read_remind', { p_document: str(f, 'document') });
  if (error) fail(error.message);
  ok(tx('{n} people were reminded.', { n: data ?? 0 }), back(f));
}
