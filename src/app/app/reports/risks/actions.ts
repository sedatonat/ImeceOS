'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, num, str } from '@/lib/form';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HOME = '/app/reports/risks';
const refresh = () => { for (const p of [HOME, '/app/alerts']) revalidatePath(p); };

/** Writes a new risk down or corrects one. The database decides who may, gives the number and keeps a line in the history when a figure changes. */
export async function saveRisk(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id');
  if (!str(f, 'title')) fail(tx('Write what may go wrong.'));
  if (id) await recall(() => supabase.from('rk_risks').select('title, cause, sign, action').eq('id', id));
  const { data, error } = await supabase.rpc('rk_save', { p: {
    id, title: str(f, 'title'), project: str(f, 'project_id'), kind: str(f, 'kind'), cause: str(f, 'cause'), sign: str(f, 'sign'), chance: str(f, 'chance'), amount: moneyIn(f, 'amount'), currency: str(f, 'currency'), days: num(f, 'days'),
    response: str(f, 'response'), action: str(f, 'action'), action_due: str(f, 'action_due'), owner: str(f, 'owner'), review_on: str(f, 'review_on'), source: str(f, 'source'), link: str(f, 'link'),
  } });
  if (error) fail(error);
  await audit(supabase, user, id ? 'risk_change' : 'risk_create', String(data), { title: str(f, 'title') });
  refresh();
  ok(id ? tx('Saved') : tx('The risk is written down. Its owner gets a message.'), `${HOME}?id=${data}`);
}
/** Today's look: the figures of today, one line, the day of the next look. */
export async function lookAtRisk(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  const { error } = await supabase.rpc('rk_review', { p_id: id, p: { chance: str(f, 'chance'), amount: moneyIn(f, 'amount'), days: num(f, 'days'), note: str(f, 'note'), next: str(f, 'next'), action_done: bool(f, 'action_done') } });
  if (error) fail(error);
  await audit(supabase, user, 'risk_look', id, { chance: str(f, 'chance') });
  refresh();
  ok(tx('Saved'), str(f, 'back') ?? HOME);
}
/** It happened, it can no longer happen, or it is open again. */
export async function endRisk(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, status = str(f, 'status') ?? '';
  if (status !== 'open' && !str(f, 'note')) fail(tx('Write in one line how it ended.'));
  const { error } = await supabase.rpc('rk_end', { p_id: id, p_status: status, p: { amount: moneyIn(f, 'amount'), days: num(f, 'days'), note: str(f, 'note') } });
  if (error) fail(error);
  await audit(supabase, user, 'risk_end', id, { status });
  refresh();
  ok(status === 'open' ? tx('The risk is open again.') : tx('Saved'), str(f, 'back') ?? HOME);
}
/** Not a risk for us: the hint stays away for a month. */
export async function passSignal(f: FormData) {
  const { supabase, user } = await requireActive(), key = str(f, 'key')!;
  const { error } = await supabase.rpc('rk_pass', { p_key: key, p_until: null });
  if (error) fail(error);
  await audit(supabase, user, 'risk_pass', key, {});
  refresh();
  ok(tx('Put aside for 30 days.'), str(f, 'back') ?? HOME);
}
