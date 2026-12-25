'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { fail, ok } from '@/lib/fail';
import { moneyIn, num, str } from '@/lib/form';
import { notNumber } from '@/lib/number';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HERE = '/app/wms/handed', again = () => revalidatePath(HERE);
const paid = (f: FormData, k: string) => { const v = moneyIn(f, k); if (str(f, k) && v === null) fail(notNumber(str(f, k))); return v; };

export async function saveHanded(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id'), items = f.getAll('item').map(String).filter(Boolean);
  const { data, error } = await supabase.rpc('wh_handed_save', { p_id: id, p: { po: str(f, 'po'), name: str(f, 'name'), ...(items.length || !id ? { items } : {}), unit: str(f, 'unit'), work: str(f, 'work'), work_unit: str(f, 'work_unit'), per_unit: num(f, 'per_unit'), waste_pct: num(f, 'waste_pct'), price: paid(f, 'price'), currency: str(f, 'currency'), note: str(f, 'note') ?? '' } });
  if (error) fail(error);
  again();
  if (!id) redirect(`${HERE}?id=${data}`);
}
export async function countHanded(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('wh_handed_count', { p_id: str(f, 'id'), p: { on: str(f, 'on'), work: num(f, 'work'), left: num(f, 'left') ?? 0, scrap: num(f, 'scrap') ?? 0, with: str(f, 'with') } });
  if (error) fail(error);
  again();
}
export async function undoCount(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('wh_handed_undo', { p_count: str(f, 'count') });
  if (error) fail(error);
  again();
}
/** The missing material is accepted with a reason, or becomes a claim against the subcontractor. */
export async function decideCount(f: FormData) {
  const { supabase } = await requireActive(), how = str(f, 'how');
  const { error } = await supabase.rpc('wh_handed_decide', { p_count: str(f, 'count'), p_how: how, p_why: str(f, 'why') });
  if (error) fail(error);
  again();
  if (how === 'charged') ok(tx('The claim stands on the supplier. His next payment asks for it.'));
}
export async function closeHanded(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('wh_handed_close', { p_id: str(f, 'id'), p_open: str(f, 'open') === '1' });
  if (error) fail(error);
  again();
}
/** Slips that did not say for whom the material was. */
export async function nameSlips(f: FormData) {
  const { supabase } = await requireActive(), rows = f.getAll('slip').map(String).filter(Boolean).map((x) => x.split('|')), by = new Map<string, string[]>();
  if (!rows.length) fail(tx('Tick at least one slip.'));
  for (const [doc, po] of rows) by.set(po, [...(by.get(po) ?? []), doc]);
  for (const [po, docs] of by) { const { error } = await supabase.rpc('wh_handed_name', { p_docs: docs, p_po: po }); if (error) fail(error); }
  again();
}
export async function unnameSlip(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('wh_handed_name', { p_docs: [str(f, 'doc')], p_po: null });
  if (error) fail(error);
  again();
}
