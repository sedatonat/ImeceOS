'use server';
import { revalidatePath } from 'next/cache';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { loadCrews, loadJobs } from '@/lib/site-day-server';
import { bool, moneyIn, num, str } from '@/lib/form';
import { tx } from '@/lib/tx';

const refresh = () => revalidatePath('/app/site/result', 'layout');
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const setup = (p: string | null) => `/app/site/result/setup?p=${p}`;

/** Quantities of one day, crew by crew. They are written into the daily report of that day. */
export async function saveDay(f: FormData) {
  const { supabase } = await requireActive(), project = str(f, 'project_id'), day = str(f, 'day');
  const rows = [...f.keys()].filter((k) => k.startsWith('crew:')).map((k) => {
    const i = k.slice(5), out = [...f.keys()].filter((q) => q.startsWith(`q:${i}:`)).map((q) => ({ job: q.split(':')[2], qty: num(f, q) })), other = str(f, `job:${i}`);
    if (other) out.push({ job: other, qty: num(f, `qty:${i}`) });
    return { crew: str(f, k), out: out.filter((o) => o.qty && o.qty > 0), reason: str(f, `reason:${i}`), lost: num(f, `lost:${i}`), note: str(f, `note:${i}`) };
  });
  await recall(() => supabase.from('timesheets').select('crew').eq('project_id', project!).eq('work_date', day!));
  const { error } = await supabase.rpc('st_day_save', { p_project: project, p_day: day, p_rows: rows });
  if (error) fail(error.message);
  refresh(); revalidatePath('/app/site/daily');
  ok(tx('Saved into the daily report.'), `/app/site/result?p=${project}&d=${day}`);
}
export async function saveJob(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id'), project_id = str(f, 'project_id');
  const row = { name: str(f, 'name'), unit: str(f, 'unit'), hours: num(f, 'hours'), crew: str(f, 'crew'), work_code: str(f, 'work_code'), is_active: id ? bool(f, 'is_active') : true };
  if (!row.name || !row.unit || !row.hours || row.hours <= 0) fail(tx('Write the job, its unit and the hours for one unit.'));
  await recall(() => loadCrews(supabase, 30), () => loadJobs(supabase, project_id!));
  must(id ? await supabase.from('st_jobs').update(row).eq('id', id).select('id') : await supabase.from('st_jobs').insert({ ...row, project_id }).select('id'));
  refresh();
  ok(tx('Saved'), setup(project_id));
}
/** The norm becomes what the job really took. */
export async function takeRealRate(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('st_jobs').update({ hours: num(f, 'hours'), source: 'own' }).eq('id', str(f, 'id')!).select('id'));
  refresh();
  ok(tx('The norm is now what the job really takes.'), setup(str(f, 'project_id')));
}
export async function saveHourCost(f: FormData) {
  const { supabase } = await requireActive(), project_id = str(f, 'project_id'), hour_cost = moneyIn(f, 'hour_cost');
  if (!hour_cost || hour_cost <= 0) fail(tx('Enter what one hour costs.'));
  must(await supabase.from('st_rates').upsert({ project_id, hour_cost, currency: str(f, 'currency') ?? 'TRY' }, { onConflict: 'project_id' }).select('project_id'));
  refresh();
  ok(tx('Saved'), setup(project_id));
}
/** Which firm each crew belongs to; an empty box means our own people. */
export async function saveCrewFirms(f: FormData) {
  const { supabase } = await requireActive(), project_id = str(f, 'project_id')!;
  const all = [...f.keys()].filter((k) => k.startsWith('crew:')).map((k) => ({ project_id, crew: str(f, k)!, vendor_id: str(f, `firm:${k.slice(5)}`) })), ours = all.filter((c) => !c.vendor_id).map((c) => c.crew), theirs = all.filter((c) => c.vendor_id);
  await recall(() => loadCrews(supabase, 30));
  if (theirs.length) must(await supabase.from('st_crews').upsert(theirs, { onConflict: 'project_id,crew' }).select('id'));
  if (ours.length) {
    // Found by name here, not in the request: the names on the screen may be the English ones.
    const { data } = await supabase.from('st_crews').select('id, crew').eq('project_id', project_id), gone = (data ?? []).filter((c) => ours.includes(c.crew)).map((c) => c.id);
    const { error } = gone.length ? await supabase.from('st_crews').delete().in('id', gone) : { error: null };
    if (error) fail(error.message);
  }
  refresh();
  ok(tx('Saved'), setup(project_id));
}
