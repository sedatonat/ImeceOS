'use server';
import { revalidatePath } from 'next/cache';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { loadCrews } from '@/lib/site-day-server';
import { bool, num, str } from '@/lib/form';
import { tx } from '@/lib/tx';

const refresh = () => revalidatePath('/app/site/talks', 'layout');
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };

export async function saveTalk(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id'), topic_id = str(f, 'topic_id'), project_id = str(f, 'project_id');
  const names = String(f.get('names') ?? '').split(/[\n;]/).map((n) => n.trim()).filter(Boolean), people = num(f, 'people') ?? names.length;
  let title = str(f, 'title');
  if (topic_id && !title) title = (await supabase.from('hse_topics').select('title').eq('id', topic_id).maybeSingle()).data?.title ?? null;
  if (!project_id) fail(tx('Choose the project.'));
  if (!title) fail(tx('Choose a topic or write one.'));
  if (!people) fail(tx('Enter how many people were there.'));
  await recall(() => loadCrews(supabase));
  const row = { project_id, held_on: str(f, 'held_on'), topic_id, title, crew: str(f, 'crew'), led_by: str(f, 'led_by'), people: Math.max(Math.round(people), names.length), names: names.join('\n') || null, minutes: num(f, 'minutes') ?? 10, note: str(f, 'note') };
  const r = id ? await supabase.from('hse_talks').update(row).eq('id', id).select('id') : await supabase.from('hse_talks').insert(row).select('id');
  must(r);
  refresh();
  ok(tx('The talk is recorded.'), `/app/site/talks?p=${project_id}&id=${(r.data as { id: string }[])[0].id}`);
}
export async function deleteTalk(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('hse_talks').delete().eq('id', str(f, 'id')!).select('id'));
  refresh();
  ok(tx('The record is deleted.'), '/app/site/talks');
}
const list = (f: FormData, k: string) => String(f.get(k) ?? '').split(',').map((w) => w.trim().toLocaleLowerCase('tr')).filter(Boolean);
export async function saveTopic(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id');
  const row = { title: str(f, 'title'), title_en: str(f, 'title_en'), points: str(f, 'points'), points_en: str(f, 'points_en'), words: list(f, 'words'), permits: f.getAll('permits').map(String), weather: f.getAll('weather').map(String) };
  if (!row.title || !row.points) fail(tx('Write the title and at least one point.'));
  must(id ? await supabase.from('hse_topics').update({ ...row, is_active: bool(f, 'is_active') }).eq('id', id).select('id') : await supabase.from('hse_topics').insert({ ...row, code: `own_${Date.now().toString(36)}` }).select('id'));
  refresh();
  ok(tx('Saved'), '/app/site/talks/topics');
}
