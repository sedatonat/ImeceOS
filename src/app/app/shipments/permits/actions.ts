'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { parseMoney } from '@/lib/number';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HOME = '/app/shipments/permits', refresh = () => revalidatePath(HOME);
const text = <K extends string>(f: FormData, ...keys: K[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)])) as Record<K, string | null>;

export async function saveStay(f: FormData) {
  const { supabase, user } = await requireActive(), deposit = parseMoney(str(f, 'deposit'));
  if (str(f, 'deposit') && !(deposit! > 0)) fail(tx('Enter an amount greater than zero.'));
  const { data, error } = await supabase.rpc('lg_stay_save', { p: { ...text(f, 'id', 'project_id', 'number', 'title', 'point', 'in_on', 'until_on', 'currency', 'owner_id', 'note'), deposit, assets: f.getAll('asset').map(String), things: (str(f, 'things') ?? '').split('\n') } });
  if (error) fail(error.message);
  await audit(supabase, user, 'lg_stay_save', data as string);
  refresh();
  ok(tx('Saved'), `${HOME}?id=${data}`);
}
const DONE: Record<string, () => string> = {
  asked: () => tx('Entered: customs has the application.'), extended: () => tx('Entered: the permit runs longer.'), refused: () => tx('Entered. The machines have to be out by the last day.'),
  out: () => tx('Entered: it has left the country.'), final: () => tx('Entered: it stays in the country for good.'), back: () => tx('The permit is open again.'),
};
/** An extension, the way out, or the import for good: each with its day. */
export async function stepStay(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, kind = str(f, 'kind') ?? '', { error } = await supabase.rpc('lg_stay_step', { p_id: id, p: { ...text(f, 'kind', 'on', 'until_on', 'ref_no', 'note'), items: f.getAll('item').map(String) } });
  if (error) fail(error.message);
  await audit(supabase, user, 'lg_stay_step', id, { kind });
  refresh();
  ok(DONE[kind]?.() ?? tx('Saved'), `${HOME}?id=${id}`);
}
export async function dropStay(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('lg_stay_drop', { p_id: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'lg_stay_delete', id);
  refresh();
  ok(tx('Deleted.'), HOME);
}
