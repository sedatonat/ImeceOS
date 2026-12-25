'use server';
import { revalidatePath } from 'next/cache';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { between, bool, str } from '@/lib/form';
import { fmtDay } from '@/lib/format';
import { loadNoRule } from '@/lib/papers-server';
import { tx } from '@/lib/tx';

const AT = '/app/hr/training', refresh = () => revalidatePath(AT, 'layout');
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (Array.isArray(r.data) && !r.data.length) fail(tx('You do not have permission for this action.')); };

/** Which job needs which paper. */
export async function savePaper(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id');
  const row = { name: str(f, 'name'), kind: str(f, 'kind') ?? 'training', months: between(f, 'months', tx('Months'), 1, 240), lead_days: between(f, 'lead_days', tx('Days'), 0, 365) ?? 60, scope: str(f, 'scope') ?? 'titles', titles: [...new Set(String(f.get('titles') ?? '').split('\n').map((t) => t.trim()).filter(Boolean))], is_active: id ? bool(f, 'is_active') : true };
  if (!row.name) fail(tx('Write the name of the paper.'));
  if (row.scope === 'titles' && !row.titles.length) fail(tx('Write at least one job, or choose "Everybody".'));
  await recall(() => loadNoRule(supabase), async () => { if (id) await supabase.from('hr_papers').select('name, titles').eq('id', id); });
  must(id ? await supabase.from('hr_papers').update(row).eq('id', id).select('id') : await supabase.from('hr_papers').insert(row).select('id'));
  refresh();
  ok(tx('The rule is saved.'), `${AT}?rules=1`);
}
export async function saveTraining(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id'), people = f.getAll('who').map(String), site = str(f, 'site');
  const day = str(f, 'day');
  if (!day) fail(tx('Choose the day.'));
  if (!id && !people.length) fail(tx('Tick the people who take part.'));
  const { data, error } = await supabase.rpc('hr_training_save', { p: { id, paper: str(f, 'paper'), project: site === 'office' ? null : site, day, place: str(f, 'place'), trainer: str(f, 'trainer'), seats: between(f, 'seats', tx('Places in the training'), 1, 1000), note: str(f, 'note'), ...(id && !f.has('list') ? {} : { people }) } });
  if (error) fail(error.message);
  refresh();
  ok(id ? tx('The training is saved.') : tx('The training is planned for {d}: {n} people.', { d: fmtDay(day), n: people.length }), `${AT}?t=${data}`);
}
/** Whoever came gets the new paper, in one step. */
export async function holdTraining(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id'), came = f.getAll('came').map(String);
  if (!came.length) fail(tx('Tick who came.'));
  const { data, error } = await supabase.rpc('hr_training_held', { p_id: id, p_day: str(f, 'held_on'), p_came: came, p_until: str(f, 'until') });
  if (error) fail(error.message);
  refresh(); revalidatePath('/app/hr', 'layout');
  ok(tx('{n} people have the new paper on their card.', { n: Number(data) }), `${AT}?t=${id}`);
}
export async function dropTraining(f: FormData) {
  const { supabase } = await requireActive(), { error } = await supabase.rpc('hr_training_drop', { p_id: str(f, 'id') });
  if (error) fail(error.message);
  refresh();
  ok(tx('The training is called off.'), AT);
}
/** Somebody does not need a paper the rule asks for; an empty reason takes the exemption back. */
export async function saveExempt(f: FormData) {
  const { supabase } = await requireActive(), why = str(f, 'why'), off = str(f, 'off') === '1';
  if (!off && !why) fail(tx('Write why this person does not need the paper.'));
  await recall(() => supabase.from('hr_paper_exempt').select('why').eq('employee_id', str(f, 'employee')!));
  const { error } = await supabase.rpc('hr_exempt_save', { p_employee: str(f, 'employee'), p_paper: str(f, 'paper'), p_why: off ? null : why, p_until: off ? null : str(f, 'until') });
  if (error) fail(error.message);
  refresh();
  ok(off ? tx('The rule counts for this person again.') : tx('Saved: this person does not need the paper.'));
}
