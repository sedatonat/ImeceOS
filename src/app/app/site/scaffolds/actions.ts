'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { between, bool, num, str } from '@/lib/form';
import { OTHER, pointsOf, type CheckKind, type SKind } from '@/lib/scaffolds';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const refresh = () => revalidatePath('/app/site/scaffolds');
const home = (id: unknown) => `/app/site/scaffolds?id=${id}`;
const text = <K extends string>(f: FormData, ...keys: K[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)])) as Record<K, string | null>;

export async function saveScaffold(f: FormData) {
  const { supabase, user } = await requireActive(), height_m = num(f, 'height_m'), max_kg = between(f, 'max_kg', tx('Load on one square metre (kg)'), 1, 20000), every_days = between(f, 'every_days', tx('Check every (days)'), 1, 31);
  if (height_m !== null && !(height_m > 0 && height_m < 1000)) fail(tx('The height is a number of metres.'));
  const { data, error } = await supabase.rpc('hse_scaffold_save', { p: { ...text(f, 'id', 'project_id', 'kind', 'title', 'location_id', 'vendor_id', 'drawn_by', 'drawn_on', 'contact', 'note'), drawn: bool(f, 'drawn'), height_m, max_kg, every_days } });
  if (error) fail(error.message);
  await audit(supabase, user, 'hse_scaffold_save', data as string);
  refresh();
  ok(tx('Saved'), home(data));
}
/** Every point is answered; one "no" closes it until it is looked at again. */
export async function saveCheck(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, kind = str(f, 'check') as CheckKind, { data: x } = await supabase.from('hse_scaffolds').select('kind').eq('id', id).maybeSingle();
  if (!x) fail(tx('Record not found'));
  const codes = [...pointsOf(x!.kind as SKind, kind).map(([c]) => c), OTHER], said = codes.map((c) => [c, str(f, `p_${c}`)] as const), remark = str(f, 'remark');
  if (said.some(([, v]) => v !== 'yes' && v !== 'no')) fail(tx('Answer every point.'));
  const failed = said.filter(([, v]) => v === 'no').map(([c]) => c);
  if (failed.includes(OTHER) && !remark) fail(tx('Write what else is not in order.'));
  const { error } = await supabase.rpc('hse_scaffold_check', { p_id: id, p: { kind, on: str(f, 'on'), ok: !failed.length, failed, remark, person: str(f, 'person') } });
  if (error) fail(error.message);
  await audit(supabase, user, 'hse_scaffold_check', id, { kind, failed });
  refresh();
  ok(failed.length ? tx('Entered. Nobody may use it until it is checked again.') : kind === 'strike' ? tx('Entered. It may be taken down.') : tx('Entered. It may be used.'), home(id));
}
export async function afterStorm(f: FormData) {
  const { supabase, user } = await requireActive(), project = str(f, 'project_id')!, { data, error } = await supabase.rpc('hse_scaffold_storm', { p_project: project });
  if (error) fail(error.message);
  await audit(supabase, user, 'hse_scaffold_storm', project, { n: data });
  refresh();
  ok(tx('{n} tags turned red until somebody has looked.', { n: Number(data) }));
}
export async function takenDown(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('hse_scaffold_gone', { p_id: id, p_on: str(f, 'on') });
  if (error) fail(error.message);
  await audit(supabase, user, 'hse_scaffold_gone', id);
  refresh();
  ok(tx('Entered that it was taken down.'), '/app/site/scaffolds');
}
export async function dropScaffold(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('hse_scaffold_drop', { p_id: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'hse_scaffold_delete', id);
  refresh();
  ok(tx('Deleted.'), '/app/site/scaffolds');
}
