'use server';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, num, str } from '@/lib/form';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HOME = '/app/logistics/containers';
const at = (f: FormData) => str(f, 'back') ?? HOME;
const shown = (s: SupabaseClient, ids: string[]) => s.from('containers').select('place:return_place, note').in('id', ids);

/** The next step of a container; boxes of the same voyage that stand at the same point can go along. */
export async function stepBox(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, step = str(f, 'step')!, ids = [id, ...(bool(f, 'also') ? (str(f, 'others') ?? '').split(',').filter(Boolean) : [])];
  await recall(() => shown(supabase, ids));
  for (const x of ids) {
    const { error } = await supabase.rpc('lg_container_step', { p_id: x, p_step: step, p: { on: str(f, 'on'), place: str(f, 'place') } });
    if (error) fail(error);
  }
  await audit(supabase, user, 'container_step', id, { step, boxes: ids.length });
  revalidatePath(HOME);
  ok(ids.length > 1 ? tx('Recorded for {n} containers.', { n: ids.length }) : tx('Saved'), at(f));
}
export async function undoBox(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { error } = await supabase.rpc('lg_container_step', { p_id: id, p_step: 'undo' });
  if (error) fail(error);
  await audit(supabase, user, 'container_step_undone', id, {});
  revalidatePath(HOME);
  ok(tx('The last step is taken back.'), at(f));
}
/** Line, free days, return place, the reason of the delay and a note. */
export async function setBox(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, p: Record<string, string | null> = {};
  for (const k of ['line', 'free', 'place', 'reason', 'note']) if (f.has(k)) p[k] = str(f, k);
  await recall(() => shown(supabase, [id]));
  const { error } = await supabase.rpc('lg_container_step', { p_id: id, p_step: 'set', p });
  if (error) fail(error);
  await audit(supabase, user, 'container_edit', id, p);
  revalidatePath(HOME);
  ok(tx('Saved'), at(f));
}
/** What the line charged for the waiting; it becomes a cost of the orders in the box. */
export async function billBox(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, amount = moneyIn(f, 'amount');
  if (!amount || amount < 0) fail(tx('Enter an amount'));
  const { error } = await supabase.rpc('lg_container_step', { p_id: id, p_step: 'bill', p: { company: str(f, 'company'), number: str(f, 'number'), on: str(f, 'on'), amount, currency: str(f, 'currency'), days: num(f, 'days'), charge_back: bool(f, 'charge_back') } });
  if (error) fail(error);
  await audit(supabase, user, 'container_bill', id, { amount });
  for (const x of [HOME, '/app/supply-chain/real-cost', '/app/shipments/invoices']) revalidatePath(x);
  ok(tx('Saved. The amount is now part of the cost of the orders in this container.'), at(f));
}
/** Free time and daily rates of a shipping line. */
export async function saveTariff(f: FormData) {
  const { supabase, user } = await requireActive(), free = num(f, 'free_days');
  if (free === null || free < 0) fail(tx('Enter the free days.'));
  const steps = [1, 2, 3].map((i) => ({ days: num(f, `days${i}`), rate: moneyIn(f, `rate${i}`) })).filter((s) => s.rate !== null && s.rate > 0).map((s, i, all) => (i === all.length - 1 ? { rate: s.rate } : { days: s.days, rate: s.rate }));
  if (steps.slice(0, -1).some((s) => !('days' in s) || !s.days)) fail(tx('Write for how many days each rate counts; only the last one goes on without an end.'));
  const row = { line: str(f, 'line'), country: str(f, 'country')?.toUpperCase() ?? null, size: str(f, 'size'), free_days: free, steps, currency: str(f, 'currency') ?? 'USD', since: str(f, 'since') ?? undefined, note: str(f, 'note') };
  const { data, error } = await supabase.from('lg_container_terms').insert(row).select('id').single();
  if (error) fail(error);
  await audit(supabase, user, 'container_tariff', data!.id, row);
  revalidatePath(HOME);
  ok(tx('Saved'), `${HOME}?v=terms`);
}
export async function dropTariff(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { data, error } = await supabase.from('lg_container_terms').delete().eq('id', id).select('id').maybeSingle();
  if (error) fail(error);
  if (!data) fail(tx('You do not have permission for this action.'));
  await audit(supabase, user, 'container_tariff_removed', id, {});
  revalidatePath(HOME);
  ok(tx('Deleted'), `${HOME}?v=terms`);
}
