'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { between, str } from '@/lib/form';
import { draftOf, TEMPLATE_NAME, type Template } from '@/lib/permits';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HOME = '/app/completions/occupancy', refresh = () => revalidatePath(HOME);
const text = <K extends string>(f: FormData, ...keys: K[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)])) as Record<K, string | null>;

export async function saveSet(f: FormData) {
  const { supabase, user } = await requireActive(), t = (str(f, 'template') ?? 'none') as Template, { data, error } = await supabase.rpc('cm_permit_set_save', { p: { ...text(f, 'id', 'project_id', 'title', 'target_on', 'note'), rows: t in TEMPLATE_NAME ? draftOf(t) : [] } });
  if (error) fail(error.message);
  await audit(supabase, user, 'cm_permit_set_save', data as string);
  refresh();
  ok(tx('Saved'), `${HOME}?set=${data}`);
}
export async function dropSet(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('cm_permit_set_drop', { p_id: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'cm_permit_set_delete', id);
  refresh();
  ok(tx('Deleted.'), HOME);
}
export async function savePermit(f: FormData) {
  const { supabase, user } = await requireActive(), days = between(f, 'days', tx('Usual time (days)'), 0, 365), { data, error } = await supabase.rpc('cm_permit_save', { p: { ...text(f, 'id', 'set_id', 'title', 'office', 'owner_id', 'ref_no', 'note'), days, after: f.getAll('after').map(String) } });
  if (error) fail(error.message);
  await audit(supabase, user, 'cm_permit_save', data as string);
  refresh();
  ok(tx('Saved'), `${HOME}?set=${str(f, 'set_id')}&id=${data}`);
}
/** Asked for, sent back, there: each with its day. */
export async function stepPermit(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, kind = str(f, 'kind'), { error } = await supabase.rpc('cm_permit_step', { p_id: id, p: text(f, 'kind', 'on', 'note', 'ref_no') });
  if (error) fail(error.message);
  await audit(supabase, user, 'cm_permit_step', id, { kind });
  refresh();
  ok(kind === 'got' ? tx('Entered: the paper is there.') : kind === 'asked' ? tx('Entered: it is at the office.') : kind === 'returned' ? tx('Entered: it has to be asked for again.') : tx('Taken one step back.'), `${HOME}?set=${str(f, 'set_id')}&id=${id}`);
}
export async function dropPermit(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('cm_permit_drop', { p_id: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'cm_permit_delete', id);
  refresh();
  ok(tx('Deleted.'), `${HOME}?set=${str(f, 'set_id')}`);
}
