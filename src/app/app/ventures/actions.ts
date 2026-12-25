'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { between, bool, moneyIn, num, str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const refresh = () => revalidatePath('/app/ventures', 'layout');
const back = (f: FormData, to: string) => { const v = str(f, 'back'); return v && /^\/app\/ventures(\/|\?|$)/.test(v) ? v : to; };
const text = <K extends string>(f: FormData, ...keys: K[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)])) as Record<K, string | null>;

// ── The venture and its partners ──
export async function saveVenture(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), ours = str(f, 'ours'), lead = str(f, 'lead');
  const partners = f.getAll('row').map(String).flatMap((i) => (str(f, `name_${i}`) ? [{ id: str(f, `id_${i}`), name: str(f, `name_${i}`), share: num(f, `share_${i}`), ours: ours === i, lead: lead === i, does: str(f, `does_${i}`), person: str(f, `person_${i}`), contact: str(f, `contact_${i}`) }] : []));
  const p = { ...text(f, 'id', 'project_id', 'name', 'form', 'currency', 'signed_on', 'both_for', 'split_rule', 'owner_id', 'note'), call_days: between(f, 'call_days', tx('Days to pay'), 0, 180), late_pct: num(f, 'late_pct'), both_over: moneyIn(f, 'both_over'), quiet_days: between(f, 'quiet_days', tx('Days to answer'), 1, 180), partners };
  const { data, error } = await supabase.rpc('jv_save', { p });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_save', data as string);
  refresh();
  ok(id ? tx('Saved') : tx('Saved. Now enter what every partner has given so far.'), `/app/ventures?v=${data}`);
}
export async function closeVenture(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, on = str(f, 'on'), { error } = await supabase.rpc('jv_close', { p_id: id, p_on: on });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_close', id, { on });
  refresh();
  ok(on ? tx('Closed.') : tx('It is open again.'), `/app/ventures?v=${id}`);
}
export async function dropVenture(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('jv_drop', { p_id: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_drop', id);
  refresh();
  ok(tx('Deleted.'), '/app/ventures');
}

// ── Calls for money, and what the partners gave ──
export async function saveCall(f: FormData) {
  const { supabase, user } = await requireActive(), { data, error } = await supabase.rpc('jv_call_save', { p: { ...text(f, 'id', 'venture_id', 'asked_on', 'due_on', 'why'), amount: moneyIn(f, 'amount') } });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_call_save', data as string);
  refresh();
  ok(str(f, 'id') ? tx('Saved') : tx('Entered. Send the text to every partner.'), `/app/ventures/calls?${str(f, 'v') ? `v=${str(f, 'v')}&` : ''}id=${data}`);
}
export async function dropCall(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('jv_call_drop', { p_id: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_call_drop', id);
  refresh();
  ok(tx('Deleted.'), back(f, '/app/ventures/calls'));
}
export async function saveMove(f: FormData) {
  const { supabase, user } = await requireActive(), partner = str(f, 'partner_id'), given = str(f, 'venture_id');
  // The list of partners shows those of every venture: the venture follows from the partner
  const { data: p } = partner ? await supabase.from('jv_partners').select('venture_id').eq('id', partner).maybeSingle() : { data: null };
  const { data, error } = await supabase.rpc('jv_move_save', { p: { ...text(f, 'id', 'on', 'kind', 'call_id', 'what'), partner_id: partner, venture_id: given ?? p?.venture_id ?? null, amount: moneyIn(f, 'amount') } });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_move_save', data as string);
  refresh();
  ok(tx('Saved'), back(f, `/app/ventures/calls?t=given&m=${data}`));
}
export async function agreeMove(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, on = str(f, 'on'), { error } = await supabase.rpc('jv_move_agree', { p_id: id, p_on: on, p_amount: moneyIn(f, 'amount') });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_move_agree', id, { on });
  refresh();
  ok(on ? tx('Accepted. It counts from now on.') : tx('The acceptance is taken back.'), back(f, `/app/ventures/calls?t=given&m=${id}`));
}
export async function dropMove(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('jv_move_drop', { p_id: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_move_drop', id);
  refresh();
  ok(tx('Deleted.'), back(f, '/app/ventures/calls?t=given'));
}

// ── Decisions ──
export async function saveMatter(f: FormData) {
  const { supabase, user } = await requireActive(), { data, error } = await supabase.rpc('jv_matter_save', { p: { ...text(f, 'id', 'venture_id', 'title', 'why', 'asked_on', 'needed_on'), amount: moneyIn(f, 'amount') } });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_matter_save', data as string);
  refresh();
  ok(str(f, 'id') ? tx('Saved') : tx('Entered. Send the text to every partner.'), `/app/ventures/decisions?${str(f, 'v') ? `v=${str(f, 'v')}&` : ''}id=${data}`);
}
export async function answerMatter(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, vote = str(f, 'vote');
  if (!vote && !bool(f, 'clear')) fail(tx('Choose yes or no.'));
  const { data, error } = await supabase.rpc('jv_vote', { p_matter: id, p_partner: str(f, 'partner_id'), p_vote: vote, p_on: str(f, 'on'), p_person: str(f, 'person'), p_note: str(f, 'note') });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_vote', id, { vote });
  refresh();
  ok(data === 'agreed' ? tx('Everybody has said yes. The matter is settled.') : tx('Saved'), back(f, `/app/ventures/decisions?id=${id}`));
}
export async function silenceMatter(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('jv_silence', { p_matter: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_silence', id);
  refresh();
  ok(tx('The silence is entered as a yes, with the day on which it became one.'), back(f, `/app/ventures/decisions?id=${id}`));
}
export async function endMatter(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, state = str(f, 'state')!, { error } = await supabase.rpc('jv_matter_end', { p_matter: id, p_state: state, p_on: str(f, 'on'), p_result: str(f, 'result') });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_matter_end', id, { state });
  refresh();
  ok(state === 'open' ? tx('It is open again.') : tx('Settled.'), back(f, `/app/ventures/decisions?id=${id}`));
}
/** A question that nobody has answered may go: it was a mistake. */
export async function dropMatter(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('jv_matter_drop', { p_id: id });
  if (error) fail(error.message);
  await audit(supabase, user, 'jv_matter_drop', id);
  refresh();
  ok(tx('Deleted.'), '/app/ventures/decisions');
}
