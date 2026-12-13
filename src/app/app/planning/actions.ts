'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { cpm, findCycle, parsePredecessors, parseScheduleFile, readDate } from '@/lib/schedule';

// Permissions live in the database (RLS: saha.pl_schedules.* and saha.pl_progress.*); here we only show a readable message.
const msg = (e: any) => (/row-level security/.test(e?.message ?? '') ? tx('You are not allowed to do this.') : e?.code === '23505' ? tx('This number / code already exists.') : e?.message ?? tx('The operation failed.'));
const back = (p: string, s: string, sekme = 'program') => `/app/planning?p=${p}&s=${s}&sekme=${sekme}`;

export async function createSchedule(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id'), name = str(f, 'name');
  if (!project_id || !name) fail(tx('Project and schedule name are required.'));
  const { data, error } = await supabase.from('pl_schedules').insert({ project_id, name, source: 'manual' }).select('id').single();
  if (error) fail(error.code === '23505' ? tx('This project already has a schedule with that name.') : msg(error));
  revalidatePath('/app/planning');
  redirect(back(project_id!, data!.id));
}

export async function deleteSchedule(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, p = str(f, 'project_id')!;
  const { error } = await supabase.from('pl_schedules').delete().eq('id', id);
  if (error) fail(msg(error));
  revalidatePath('/app/planning');
  redirect(`/app/planning?p=${p}`);
}

/** Turns the predecessor text (A10FS+2, A20SS) into this activity's dependencies: old ones are deleted, new ones inserted. */
async function syncPreds(supabase: any, scheduleId: string, succId: string, text: string | null) {
  const want = parsePredecessors(text);
  const { data: acts } = await supabase.from('pl_activities').select('id, code').eq('schedule_id', scheduleId);
  const idOf = new Map<string, string>((acts ?? []).map((a: any) => [a.code, a.id]));
  const missing = want.filter((w) => !idOf.has(w.code)).map((w) => w.code);
  if (missing.length) fail(tx('Predecessor not found: {codes}', { codes: missing.join(', ') }));
  if (want.some((w) => idOf.get(w.code) === succId)) fail(tx('An activity cannot be its own predecessor.'));
  const { data: old } = await supabase.from('pl_links').select('pred_id, succ_id').eq('schedule_id', scheduleId).neq('succ_id', succId);
  const all = [...(old ?? []).map((l: any) => ({ pred: l.pred_id, succ: l.succ_id })), ...want.map((w) => ({ pred: idOf.get(w.code)!, succ: succId }))];
  const cyc = findCycle(Array.from(idOf.values()), all);
  if (cyc) { const code = new Map(Array.from(idOf.entries()).map(([c, i]) => [i, c])); fail(tx('This would create a dependency loop: {path}', { path: [...cyc, cyc[0]].map((i) => code.get(i)).join(' → ') })); }
  await supabase.from('pl_links').delete().eq('succ_id', succId);
  if (want.length) {
    const { error } = await supabase.from('pl_links').insert(want.map((w) => ({ pred_id: idOf.get(w.code), succ_id: succId, link_type: w.type, lag_days: w.lag })));
    if (error) fail(msg(error));
  }
}

export async function saveActivity(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), schedule_id = str(f, 'schedule_id')!, p = str(f, 'project_id')!;
  const row: Record<string, any> = {};
  for (const k of ['code', 'name', 'responsible', 'wps_code']) if (f.has(k)) row[k] = str(f, k);
  for (const k of ['start_date', 'finish_date']) if (f.has(k)) row[k] = readDate(str(f, k));
  if (f.has('weight')) row.weight = num(f, 'weight') ?? 1;
  if (f.has('duration')) row.duration = num(f, 'duration') === null ? null : Math.max(0, Math.round(Number(num(f, 'duration'))));
  // If duration changed but finish did not, finish is recalculated from the duration.
  if (id && f.has('duration') && str(f, 'finish_date') === str(f, '_finish0') && str(f, 'duration') !== str(f, '_dur0')) row.finish_date = null;
  if (!id && (!row.code || !row.name)) fail(tx('Please enter a code and a name.'));
  if (id && 'name' in row && !row.name) fail(tx('Name cannot be empty.'));
  if (row.start_date && row.finish_date && row.finish_date < row.start_date) fail(tx('Finish cannot be before start.'));
  const { data, error } = id
    ? await supabase.from('pl_activities').update(row).eq('id', id).select('id').single()
    : await supabase.from('pl_activities').insert({ ...row, schedule_id }).select('id').single();
  if (error) fail(msg(error));
  if (f.has('preds')) await syncPreds(supabase, schedule_id, data!.id, str(f, 'preds'));
  revalidatePath('/app/planning');
  redirect(back(p, schedule_id) + (str(f, '_q') ?? ''));
}

export async function deleteActivity(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('pl_activities').delete().eq('id', str(f, 'id')!);
  if (error) fail(msg(error));
  revalidatePath('/app/planning');
  redirect(back(str(f, 'project_id')!, str(f, 'schedule_id')!));
}

/** Critical path: dates of activities with predecessors are moved to their earliest dates. */
export async function computeDates(f: FormData) {
  const { supabase } = await requireActive();
  const s = str(f, 'schedule_id')!, p = str(f, 'project_id')!;
  const [{ data: acts }, { data: links }] = await Promise.all([
    supabase.from('pl_activities').select('id, code, start_date, finish_date, duration').eq('schedule_id', s),
    supabase.from('pl_links').select('pred_id, succ_id, link_type, lag_days').eq('schedule_id', s),
  ]);
  let r;
  try {
    r = cpm((acts ?? []).map((a) => ({ id: a.id, code: a.code, start: a.start_date, finish: a.finish_date, duration: a.duration })), (links ?? []).map((l) => ({ pred: l.pred_id, succ: l.succ_id, type: l.link_type, lag: l.lag_days })));
  } catch (e: any) { fail(e.message); }
  const changed = (acts ?? []).filter((a) => { const x = r!.rows.get(a.id)!; return x.start !== a.start_date || x.finish !== a.finish_date; });
  for (const a of changed) {
    const x = r!.rows.get(a.id)!;
    const { error } = await supabase.from('pl_activities').update({ start_date: x.start, finish_date: x.finish }).eq('id', a.id);
    if (error) fail(msg(error));
  }
  await supabase.from('pl_schedules').update({ data_date: new Date().toISOString().slice(0, 10) }).eq('id', s);
  revalidatePath('/app/planning');
  redirect(back(p, s) + `&ok=${encodeURIComponent(tx('Dates of {n} activities updated · finish {date}', { n: changed.length, date: r!.finish }))}`);
}

export async function setBaseline(f: FormData) {
  const { supabase } = await requireActive();
  const s = str(f, 'schedule_id')!, p = str(f, 'project_id')!;
  const { data, error } = await supabase.rpc('pl_set_baseline', { p_schedule: s });
  if (error) fail(msg(error));
  revalidatePath('/app/planning');
  redirect(back(p, s) + `&ok=${encodeURIComponent(tx('Baseline {n} taken', { n: data }))}`);
}

/** Weekly progress: only changed rows are saved (cumulative %). */
export async function saveProgress(f: FormData) {
  const { supabase } = await requireActive();
  const s = str(f, 'schedule_id')!, p = str(f, 'project_id')!, as_of = readDate(str(f, 'as_of'));
  if (!as_of) fail(tx('Date is required.'));
  const rows: { activity_id: string; as_of: string; pct: number }[] = [];
  for (const [k, v] of Array.from(f.entries())) {
    if (!k.startsWith('pct_')) continue;
    const id = k.slice(4), t = String(v).trim();
    if (!t) continue;
    const pct = Number(t.replace(',', '.'));
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) fail(tx('Progress must be between 0 and 100.'));
    if (String(f.get('cur_' + id) ?? '') === String(pct)) continue;
    rows.push({ activity_id: id, as_of: as_of!, pct });
  }
  if (!rows.length) fail(tx('No progress has changed.'));
  const { error } = await supabase.from('pl_progress').upsert(rows, { onConflict: 'activity_id,as_of' });
  if (error) fail(msg(error));
  revalidatePath('/app/planning');
  redirect(back(p, s, 'ilerleme') + `&ok=${encodeURIComponent(tx('Progress of {n} activities saved', { n: rows.length }))}`);
}

/** CSV / MS Project XML / P6 XER import. Same code updates; if "replace" is chosen the old activities are deleted. */
export async function importSchedule(f: FormData) {
  const { supabase } = await requireActive();
  const p = str(f, 'project_id')!;
  const file = f.get('file') as File | null;
  if (!file || !file.size) fail(tx('Choose a file.'));
  if (file!.size > 5 * 1024 * 1024) fail(tx('The file cannot be larger than 5 MB.'));
  const text = await file!.text();
  const imp = parseScheduleFile(file!.name, text);
  if (!imp.activities.length) fail(imp.warnings[0] ?? tx('No activities found in the file.'));
  const codes = new Set(imp.activities.map((a) => a.code));
  if (codes.size !== imp.activities.length) fail(tx('The same code appears more than once in the file.'));
  const cyc = findCycle(Array.from(codes), imp.links.filter((l) => codes.has(l.pred) && codes.has(l.succ)));
  if (cyc) fail(tx('The file has a dependency loop: {path}', { path: [...cyc, cyc[0]].join(' → ') }));

  let s = str(f, 'schedule_id');
  const kind = file!.name.toLowerCase().endsWith('.xer') ? 'xer' : file!.name.toLowerCase().endsWith('.xml') ? 'msp' : 'csv';
  if (!s) {
    const name = str(f, 'name') ?? file!.name.replace(/\.[^.]+$/, '');
    const { data, error } = await supabase.from('pl_schedules').insert({ project_id: p, name, source: kind }).select('id').single();
    if (error) fail(error.code === '23505' ? tx('This project already has a schedule with that name; choose the existing schedule.') : msg(error));
    s = data!.id;
  } else if (str(f, 'mode') === 'replace') {
    const { error } = await supabase.from('pl_activities').delete().eq('schedule_id', s);
    if (error) fail(msg(error));
  }
  const rows = imp.activities.map((a, i) => {
    const dur = a.duration ?? (a.start && a.finish ? Math.round((Date.parse(a.finish) - Date.parse(a.start)) / 864e5) + 1 : 1);
    return { schedule_id: s, code: a.code, name: a.name, start_date: a.start, finish_date: a.finish, duration: a.duration, weight: a.weight ?? Math.max(dur, 0), responsible: a.responsible, wps_code: a.wps, sort: i };
  });
  const { data: saved, error } = await supabase.from('pl_activities').upsert(rows, { onConflict: 'schedule_id,code' }).select('id, code');
  if (error) fail(msg(error));
  const idOf = new Map((saved ?? []).map((a) => [a.code, a.id]));
  const links = imp.links.filter((l) => idOf.has(l.pred) && idOf.has(l.succ)).map((l) => ({ pred_id: idOf.get(l.pred), succ_id: idOf.get(l.succ), link_type: l.type, lag_days: l.lag }));
  if (links.length) {
    const { error: e2 } = await supabase.from('pl_links').upsert(links, { onConflict: 'pred_id,succ_id' });
    if (e2) fail(tx('Activities imported, dependencies failed: {error}', { error: msg(e2) }));
  }
  const today = new Date().toISOString().slice(0, 10);
  const prog = imp.activities.filter((a) => a.progress && a.progress > 0).map((a) => ({ activity_id: idOf.get(a.code), as_of: today, pct: Math.min(100, a.progress!) }));
  if (prog.length) await supabase.from('pl_progress').upsert(prog, { onConflict: 'activity_id,as_of' });
  revalidatePath('/app/planning');
  const note = tx('{a} activities, {l} dependencies imported', { a: rows.length, l: links.length }) + (imp.warnings.length ? ` · ${tx('{n} warnings: {list}', { n: imp.warnings.length, list: imp.warnings.slice(0, 2).join(' ') })}` : '');
  redirect(back(p, s!) + `&ok=${encodeURIComponent(note)}`);
}
