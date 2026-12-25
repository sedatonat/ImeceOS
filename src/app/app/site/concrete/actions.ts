'use server';
import { revalidatePath } from 'next/cache';
import { LIMITS, WHY } from '@/lib/concrete-loss';
import { fail, ok } from '@/lib/fail';
import { str, within } from '@/lib/form';
import { loadEff } from '@/lib/perms';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

/** The volume by the drawing, what was not poured here, and why more or less came. */
export async function savePour(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  if (!(await loadEff(supabase, user.id, profile.role)).mod('saha/beton').edit) fail(tx('You do not have the right to do this.'));
  const drawing = within(f, 'drawing', tx('Volume by the drawing'), 0.01, 100000), left = within(f, 'left', tx('Not poured here'), 0, 100000), why = str(f, 'why');
  const { data: p } = await supabase.from('concrete_orders').select('id, qty_delivered').eq('id', str(f, 'id')).maybeSingle();
  if (!p) fail(tx('Record not found.'));
  if (left && left > Number(p.qty_delivered ?? 0)) fail(tx('More than came on the tickets'));
  const { error } = await supabase.from('concrete_orders').update({ drawing_m3: drawing, left_m3: left || null, gap_why: why && why in WHY ? why : null, gap_note: str(f, 'note')?.slice(0, 300) ?? null }).eq('id', p.id);
  if (error) fail(error);
  revalidatePath('/app/site/concrete');
}
/** The loss we accept, by element. An empty box goes back to the usual figure. */
export async function saveLimits(f: FormData) {
  const { supabase } = await requireActive(), rows = Object.keys(LIMITS).map((k) => ({ element: k, pct: within(f, k, tx('Limit'), 0, 50) })), { data: own } = await supabase.from('st_pour_limits').select('element');
  const set = rows.filter((r): r is { element: string; pct: number } => r.pct !== null), gone = rows.filter((r) => r.pct === null && own?.some((x) => x.element === r.element)).map((r) => r.element);
  if (!set.length && !gone.length) ok(tx('Nothing to change: the usual limits apply.'));
  if (set.length) { const { error } = await supabase.from('st_pour_limits').upsert(set, { onConflict: 'org_id,element' }); if (error) fail(error); }
  if (gone.length) { const { error } = await supabase.from('st_pour_limits').delete().in('element', gone); if (error) fail(error); }
  revalidatePath('/app/site/concrete');
}
