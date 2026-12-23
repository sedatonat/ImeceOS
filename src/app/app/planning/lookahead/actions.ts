'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { humanError } from '@/lib/fail';
import { requireActive } from '@/lib/session';

type Result = { error?: string };
const PATH = '/app/planning/lookahead';

/** Records the state of one constraint; null puts it back to what the records say (or to "not checked"). The database checks saha.pl_constraints.change. */
export async function setConstraint(activity: string, kind: string, status: 'clear' | 'open' | 'blocked' | null, note: string): Promise<Result> {
  const { supabase, user } = await requireActive();
  const q = status
    ? supabase.from('pl_constraints').upsert({ activity_id: activity, kind, status, note: note.slice(0, 500) }, { onConflict: 'activity_id,kind' })
    : supabase.from('pl_constraints').delete().eq('activity_id', activity).eq('kind', kind);
  const { data, error } = await q.select('id');
  if (error) return { error: humanError(error) };
  if (!data?.length) return { error: humanError({ code: '42501' }) };
  await audit(supabase, user, 'lookahead_constraint', activity, { kind, status });
  revalidatePath(PATH);
  return {};
}

/** Promises progress for a week. The database refuses it while a constraint is open or the week is over. */
export async function promise(activity: string, week: string, target: number): Promise<Result> {
  const { supabase, user } = await requireActive();
  const { error } = await supabase.from('pl_commitments').upsert({ activity_id: activity, week_start: week, target_pct: target }, { onConflict: 'activity_id,week_start' });
  if (error) return { error: humanError(error) };
  await audit(supabase, user, 'lookahead_promise', activity, { week, target });
  revalidatePath(PATH);
  return {};
}

export async function withdraw(id: string): Promise<Result> {
  const { supabase, user } = await requireActive();
  const { data, error } = await supabase.from('pl_commitments').delete().eq('id', id).select('activity_id, week_start');
  if (error) return { error: humanError(error) };
  if (!data?.length) return { error: humanError({ code: '42501' }) };
  await audit(supabase, user, 'lookahead_withdraw', data[0].activity_id, { week: data[0].week_start });
  revalidatePath(PATH);
  return {};
}

/** Why a promise of a finished week was not kept. */
export async function setReason(id: string, reason: string): Promise<Result> {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('pl_commitments').update({ miss_reason: reason || null }).eq('id', id).select('id');
  if (error) return { error: humanError(error) };
  if (!data?.length) return { error: humanError({ code: '42501' }) };
  revalidatePath(PATH);
  return {};
}
