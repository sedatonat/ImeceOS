'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { STEP, USUAL } from '@/lib/project-closing';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HOME = '/app/projects/closing';
const refresh = () => { for (const p of [HOME, '/app/projects', '/app/alerts']) revalidatePath(p); };

/** Closing begins: the chosen steps are laid out and their owners get one message each. */
export async function startClosing(f: FormData) {
  const { supabase, user } = await requireActive(), project = str(f, 'project')!;
  const steps = USUAL.filter((u) => f.get(`on_${u.key}`)).map((u) => ({ key: u.key, title: STEP[u.key], sort: u.sort, owner: str(f, `owner_${u.key}`), due: str(f, `due_${u.key}`) }));
  const { error } = await supabase.rpc('pc_start', { p_project: project, p_on: str(f, 'on'), p_steps: steps });
  if (error) fail(error);
  await audit(supabase, user, 'project_closing_start', project, { steps: steps.length });
  refresh();
  ok(tx('The closing has begun. Everybody with a step gets a message.'), `${HOME}?p=${project}`);
}
/** Done, not needed, or open again: by the one it belongs to, or by the people who close projects. */
export async function moveStep(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, to = str(f, 'to') ?? 'done';
  await recall(() => supabase.from('pc_steps').select('note').eq('id', id));
  const { error } = await supabase.rpc('pc_step', { p_id: id, p_status: to, p_on: str(f, 'on'), p_note: str(f, 'note') });
  if (error) fail(error);
  await audit(supabase, user, 'project_closing_step', id, { to });
  refresh();
  ok(tx('Saved'), str(f, 'back') ?? HOME);
}
/** Another owner or day for a step, or a step of our own. */
export async function saveStep(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), row = { owner_id: str(f, 'owner'), due_on: str(f, 'due') };
  const { data, error } = id ? await supabase.from('pc_steps').update(row).eq('id', id).select('id') : await supabase.from('pc_steps').insert({ ...row, project_id: str(f, 'project'), title: str(f, 'title')?.trim(), sort: 95 }).select('id');
  if (error || !data?.length) fail(error ?? tx('Record not found'));
  await audit(supabase, user, id ? 'project_closing_step_change' : 'project_closing_step_new', data![0].id, row);
  refresh();
  ok(tx('Saved'), str(f, 'back') ?? HOME);
}
/** The last word. With something open the reason is asked for and stays on the project. */
export async function closeProject(f: FormData) {
  const { supabase, user } = await requireActive(), project = str(f, 'project')!, note = str(f, 'note');
  const { error } = await supabase.rpc('pc_close', { p_project: project, p_note: note });
  if (error) fail(error);
  await audit(supabase, user, 'close_project', project, { note });
  refresh();
  ok(tx('The project is closed.'), `${HOME}?p=${project}`);
}
export async function reopenProject(f: FormData) {
  const { supabase, user } = await requireActive(), project = str(f, 'project')!;
  const { error } = await supabase.rpc('pc_reopen', { p_project: project });
  if (error) fail(error);
  await audit(supabase, user, 'reopen_project', project);
  refresh();
  ok(tx('The project is open again.'), `${HOME}?p=${project}`);
}
