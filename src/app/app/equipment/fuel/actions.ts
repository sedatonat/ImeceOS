'use server';
import { revalidatePath } from 'next/cache';
import { fail } from '@/lib/fail';
import { between, num, str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const again = () => revalidatePath('/app/equipment/fuel');

/** Litres read on the stick or the gauge; the book of that day is kept next to it. */
export async function saveDip(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('eq_fuel_dip', { p_tank: str(f, 'tank'), p_on: str(f, 'on'), p_litres: num(f, 'litres'), p_note: str(f, 'note') });
  if (error) fail(error);
  again();
}
/** What one machine may burn, when it differs from its class, and how much its tank holds. */
export async function saveMachine(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('eq_assets').update({ fuel_lh: between(f, 'norm', tx('Litres per hour'), 0, 500), tank_lt: between(f, 'tank_lt', tx('Its tank holds (litres)'), 1, 100000) }).eq('id', str(f, 'id')).select('id');
  if (error) fail(error);
  if (!data?.length) fail(tx('You do not have the right to do this.'));
  again();
}
/** The norm of every class: litres in one working hour, 0 for what burns none, empty when nobody knows. */
export async function saveNorms(f: FormData) {
  const { supabase } = await requireActive(), codes = f.getAll('code').map(String), rows = codes.map((c) => ({ class_code: c, lh: between(f, `lh:${c}`, `${tx('Litres per hour')} · ${c}`, 0, 500) }));
  const set = rows.filter((r): r is { class_code: string; lh: number } => r.lh !== null), gone = rows.filter((r) => r.lh === null).map((r) => r.class_code);
  if (set.length) { const { error } = await supabase.from('eq_fuel_norms').upsert(set, { onConflict: 'org_id,class_code' }); if (error) fail(error); }
  if (gone.length) { const { error } = await supabase.from('eq_fuel_norms').delete().in('class_code', gone); if (error) fail(error); }
  again();
}
