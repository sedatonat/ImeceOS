'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { DAMAGE_KINDS, papersFor, type DamageKind } from '@/lib/damages';
import { fail, ok } from '@/lib/fail';
import { between, moneyIn, num, str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HOME = '/app/contracts/damages', refresh = () => revalidatePath('/app/contracts', 'layout');
const back = (f: FormData, to: string) => { const v = str(f, 'back'); return v && /^\/app\/contracts\/(damages|papers)(\/|\?|$)/.test(v) ? v : to; };
const text = <K extends string>(f: FormData, ...keys: K[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)])) as Record<K, string | null>;

/** Whoever sees the damage reports it; the list of papers the insurer will ask for starts with the kind of damage. */
export async function reportDamage(f: FormData) {
  const { supabase, user } = await requireActive(), kind = str(f, 'kind') as DamageKind | null, guess = moneyIn(f, 'guess');
  if (kind && !DAMAGE_KINDS.includes(kind)) fail(tx('Record not found'));
  if (guess !== null && !(guess > 0)) fail(tx('The amount has to be above zero.'));
  const { data, error } = await supabase.rpc('ct_damage_report', { p: { ...text(f, 'project_id', 'kind', 'on', 'place', 'what', 'currency', 'source'), guess, papers: kind ? papersFor(kind) : [] } });
  if (error) fail(error.message);
  await audit(supabase, user, 'ct_damage_report', data as string, { kind });
  refresh();
  ok(tx('Reported. Add the photos now, while the damage can still be seen.'), `${HOME}?id=${data}`);
}
export async function saveDamage(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, guess = moneyIn(f, 'guess');
  if (guess !== null && !(guess > 0)) fail(tx('The amount has to be above zero.'));
  const { error } = await supabase.rpc('ct_damage_save', { p: { ...text(f, 'id', 'kind', 'on', 'place', 'what', 'currency', 'paper_id', 'tell_by', 'file_no', 'owner_id'), guess } });
  if (error) fail(error.message);
  await audit(supabase, user, 'ct_damage_save', id);
  refresh();
  ok(tx('Saved'), back(f, `${HOME}?id=${id}`));
}
export async function stepDamage(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, kind = str(f, 'kind'), { error } = await supabase.rpc('ct_damage_step', { p_id: id, p: { ...text(f, 'kind', 'on', 'file_no', 'expert', 'note'), amount: moneyIn(f, 'amount') } });
  if (error) fail(error.message);
  await audit(supabase, user, 'ct_damage_step', id, { kind });
  refresh();
  ok(kind === 'told' ? tx('Entered. Now collect the papers of the list.') : kind === 'paid' || kind === 'dropped' ? tx('Closed.') : kind === 'open' ? tx('It is open again.') : tx('Saved'), back(f, `${HOME}?id=${id}`));
}
/** The last entry was wrong: it goes, and the file stands where it stood before. */
export async function undoDamage(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { data, error } = await supabase.rpc('ct_damage_undo', { p_id: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'ct_damage_undo', id, { kind: data });
  refresh();
  ok(tx('The last entry is taken back.'), back(f, `${HOME}?id=${id}`));
}
export async function dropDamage(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('ct_damage_drop', { p_id: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'ct_damage_drop', id);
  refresh();
  ok(tx('Deleted.'), HOME);
}
/** One paper of the list: there today, or missing again. */
export async function tickPaper(f: FormData) {
  const { supabase } = await requireActive(), { error } = await supabase.rpc('ct_damage_paper', { p_id: str(f, 'paper'), p_on: str(f, 'on') });
  if (error) fail(error.message);
  refresh();
  ok(tx('Saved'), back(f, HOME));
}
export async function addPaper(f: FormData) {
  const { supabase } = await requireActive(), { error } = await supabase.rpc('ct_damage_paper_add', { p_damage: str(f, 'id'), p_what: str(f, 'what') });
  if (error) fail(error.message);
  refresh();
  ok(tx('Saved'), back(f, HOME));
}
export async function dropPaper(f: FormData) {
  const { supabase } = await requireActive(), { error } = await supabase.rpc('ct_damage_paper_drop', { p_id: str(f, 'paper') });
  if (error) fail(error.message);
  refresh();
  ok(tx('Deleted.'), back(f, HOME));
}
/** A record that looked like a damage for the insurer and is none. */
export async function skipHint(f: FormData) {
  const { supabase, user } = await requireActive(), source = str(f, 'source')!, { error } = await supabase.rpc('ct_damage_skip', { p_source: source, p_reason: str(f, 'reason') });
  if (error) fail(error.message);
  await audit(supabase, user, 'ct_damage_skip', source);
  refresh();
  ok(tx('It is no longer shown.'), back(f, HOME));
}
/** What a policy promises, kept with the policy. */
export async function savePolicy(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'paper_id')!, excess = moneyIn(f, 'excess'), pct = num(f, 'excess_pct');
  if (excess !== null && excess < 0) fail(tx('The amount has to be above zero.'));
  if (pct !== null && !(pct >= 0 && pct <= 100)) fail(tx('A percentage lies between 0 and 100.'));
  const { error } = await supabase.rpc('ct_policy_save', { p: { paper_id: id, covers: f.getAll('covers').map(String), tell_days: between(f, 'tell_days', tx('Days to tell the insurer'), 1, 90), excess, excess_pct: pct, lapse_months: between(f, 'lapse_months', tx('Months until the claim lapses'), 1, 240), tell_who: str(f, 'tell_who') } });
  if (error) fail(error.message);
  await audit(supabase, user, 'ct_policy_save', id);
  refresh();
  ok(tx('Saved'), `/app/contracts/papers?id=${id}`);
}
