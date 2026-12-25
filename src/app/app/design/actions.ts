'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { bool, num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { parseList, toCodes } from '@/lib/design';
import { loadNames } from '@/lib/design-server';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';

const refresh = () => { revalidatePath('/app/design', 'layout'); revalidatePath('/app/planning/lookahead'); };
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const back = (f: FormData, to: string) => { const v = str(f, 'back'); return v && /^\/app\/design(\/|\?|$)/.test(v) ? v : to; };

// ── The drawing list ──
/** Days, person and weight of one document. The database counts the earlier days back from the site day. */
export async function savePlan(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'document_id')!, weight = num(f, 'weight');
  must(await supabase.from('en_plans').upsert({ document_id: id, first_on: str(f, 'first_on'), approval_on: str(f, 'approval_on'), site_on: str(f, 'site_on'), last_stage: str(f, 'last_stage') === 'approval' ? 'approval' : 'site',
    weight: weight && weight > 0 ? weight : 1, owner_id: str(f, 'owner_id'), note: str(f, 'note') }, { onConflict: 'document_id' }).select('document_id'));
  await audit(supabase, user, 'design_plan', id);
  refresh();
  ok(tx('Saved'), back(f, '/app/design/list'));
}
export async function addList(f: FormData) {
  const { supabase, user } = await requireActive();
  const project = str(f, 'project_id');
  if (!project) fail(tx('Choose the project first.'));
  const { rows, skipped, error } = parseList(f.get('text')?.toString() ?? '');
  if (error) fail(error);
  const named = toCodes(rows, await loadNames(supabase), { discipline: str(f, 'discipline'), doc_type: str(f, 'doc_type') });
  const { data, error: e } = await supabase.rpc('en_add_planned', { p_project: project, p_rows: named.rows });
  if (e) fail(e.message);
  await audit(supabase, user, 'design_list', project!, data as Record<string, unknown>);
  refresh();
  const n = data as { added: number; dated: number };
  ok([tx('{a} new drawings, {b} known ones got their days.', { a: n.added, b: n.dated }), skipped ? tx('{n} rows without a name were left out.', { n: skipped }) : '', named.unknown ? tx('{n} discipline or type names are not in your lists; the chosen one was used for them.', { n: named.unknown }) : ''].filter(Boolean).join(' '), `/app/design/list?p=${project}&t=soon`);
}
export async function datesFromWork(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('en_dates_from_work', { p_project: str(f, 'project_id') });
  if (error) fail(error.message);
  refresh();
  ok(Number(data) ? tx('{n} drawings got their days from the work programme.', { n: Number(data) }) : tx('No drawing without a day is waited for by a work.'), back(f, '/app/design/list'));
}
/** The drawings a work cannot start without. Only what was on the form is touched. */
export async function saveNeeds(f: FormData) {
  const { supabase } = await requireActive();
  const activity = str(f, 'activity_id')!, want = new Set(f.getAll('doc').map(String)), had = f.getAll('had').map(String);
  const add = [...want].filter((x) => !had.includes(x)), gone = had.filter((x) => !want.has(x));
  if (gone.length) must(await supabase.from('en_needs').delete().eq('activity_id', activity).in('document_id', gone).select('document_id'));
  if (add.length) must(await supabase.from('en_needs').insert(add.map((document_id) => ({ activity_id: activity, document_id }))).select('document_id'));
  refresh();
  ok(want.size ? tx('This work now waits for {n} drawings.', { n: want.size }) : tx('This work waits for no drawing.'), back(f, '/app/design'));
}

// ── Questions ──
export async function saveQuestion(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('en_questions').upsert({ mail_id: str(f, 'mail_id'), activity_id: str(f, 'activity_id'), stops_work: bool(f, 'stops_work'), price_effect: bool(f, 'price_effect'), note: str(f, 'note') }, { onConflict: 'mail_id' }).select('mail_id'));
  refresh();
  ok(tx('Saved'), back(f, '/app/design/questions'));
}

// ── Interfaces ──
export async function saveInterface(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id'), giver = str(f, 'giver'), taker = str(f, 'taker'), row = { title: str(f, 'title'), detail: str(f, 'detail'), giver, taker, giver_org_id: str(f, 'giver_org_id'), taker_org_id: str(f, 'taker_org_id'), giver_id: str(f, 'giver_id'), taker_id: str(f, 'taker_id') };
  if (!row.title || !giver || !taker) fail(tx('Say what is needed, who gives it and who takes it.'));
  if (giver === taker && row.giver_org_id === row.taker_org_id) fail(tx('The giver and the taker cannot be the same.'));
  const project = str(f, 'project_id'), needed = str(f, 'needed_on');
  if (!id && (!project || !needed)) fail(tx('Choose the project and the day it is needed.'));
  const r = id ? await supabase.from('en_interfaces').update(row).eq('id', id).select('id').maybeSingle() : await supabase.from('en_interfaces').insert({ ...row, project_id: project, needed_on: needed }).select('id').maybeSingle();
  must(r);
  await audit(supabase, user, id ? 'interface_save' : 'interface_open', (r.data as { id: string }).id);
  refresh();
  ok(id ? tx('Saved') : tx('Opened. The person who gives it was told.'), back(f, `/app/design/interfaces?id=${(r.data as { id: string }).id}`));
}
export async function moveInterface(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('en_interface_move', { p_id: str(f, 'id'), p_action: str(f, 'step'), p_note: str(f, 'note'), p_on: str(f, 'on'), p_document: str(f, 'document_id') });
  if (error) fail(error.message);
  refresh();
  ok(tx('Saved. The other side was told.'), back(f, '/app/design/interfaces'));
}

// ── A new revision: what it means for those who still follow the older one ──
export async function saveEffect(f: FormData) {
  const { supabase, user } = await requireActive(), revision_id = str(f, 'revision_id')!, effect = str(f, 'effect'), note = str(f, 'note');
  if (!effect) fail(tx('Choose what the change means for them.'));
  if (!note) fail(tx('Write what was done.'));
  must(await supabase.from('en_rev_checks').upsert({ revision_id, document_id: str(f, 'document_id'), effect, note, checked_by: user.id, checked_on: todayIst() }, { onConflict: 'revision_id' }).select('revision_id'));
  await audit(supabase, user, 'design_effect', revision_id, { effect });
  refresh();
  ok(tx('Saved'), back(f, '/app/design/impact'));
}
