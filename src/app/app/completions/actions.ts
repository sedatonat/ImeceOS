'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { bool, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { USUAL_PAPERS } from '@/lib/completions';
import { loadPapers } from '@/lib/completions-server';
import { todayIst } from '@/lib/supply-chain-server';
import { tx } from '@/lib/tx';

const refresh = () => { revalidatePath('/app/completions', 'layout'); revalidatePath('/app/qaqc/completions'); };
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const back = (f: FormData, to: string) => { const v = str(f, 'back'); return v && /^\/app\/completions(\/|\?|$)/.test(v) ? v : to; };

// ── The days of the certificates ──
export async function saveTarget(f: FormData) {
  const { supabase, user } = await requireActive();
  const system = str(f, 'system_id')!, kind = str(f, 'kind')!, day = str(f, 'planned_on');
  if (!day) must(await supabase.from('cm_targets').delete().eq('system_id', system).eq('kind', kind).select('kind'));
  else must(await supabase.from('cm_targets').upsert({ system_id: system, kind, project_id: str(f, 'project_id'), planned_on: day, owner_id: str(f, 'owner_id'), note: str(f, 'note') }, { onConflict: 'system_id,kind' }).select('kind'));
  await audit(supabase, user, 'certificate_day', `${system}:${kind}`, { day });
  refresh();
  ok(tx('Saved'), back(f, '/app/completions'));
}
export async function daysFromContract(f: FormData) {
  const { supabase } = await requireActive();
  const project = str(f, 'project_id'), { data, error } = await supabase.rpc('cm_days_from_contract', { p_project: project });
  if (error) fail(error.message);
  refresh();
  ok(Number(data) ? tx('{n} certificates got their day, counted back from the end of the contract.', { n: Number(data) }) : tx('Every certificate has a day already.'), back(f, `/app/completions?p=${project}`));
}

// ── Commissioning steps ──
export async function addSteps(f: FormData) {
  const { supabase, user } = await requireActive();
  const system = str(f, 'system_id'), project = str(f, 'project_id'), common = { system_id: system, project_id: project, vendor_id: str(f, 'vendor_id'), owner_id: str(f, 'owner_id') };
  if (!system || !project) fail(tx('Choose the system first.'));
  const rows = f.getAll('pick').map(String).flatMap((i) => { const title = str(f, `title_${i}`), planned_on = str(f, `day_${i}`); return title && planned_on ? [{ ...common, sort: Number(i), title, planned_on, stage: str(f, `stage_${i}`), witness: str(f, `witness_${i}`) ?? 'none' }] : []; });
  const title = str(f, 'title');
  if (title) { const day = str(f, 'planned_on'); if (!day) fail(tx('Enter the day of the step.')); rows.push({ ...common, sort: 50, title, planned_on: day!, stage: str(f, 'stage'), witness: str(f, 'witness') ?? 'none' }); }
  if (!rows.length) fail(tx('Tick at least one step, or write your own.'));
  must(await supabase.from('cm_steps').insert(rows).select('id'));
  await audit(supabase, user, 'commissioning_steps', system!, { n: rows.length });
  refresh();
  ok(tx('{n} steps are in the plan.', { n: rows.length }), back(f, `/app/completions/weeks?p=${project}`));
}
export async function saveStep(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  if (!str(f, 'title') || !str(f, 'planned_on')) fail(tx('A step needs a name and a day.'));
  must(await supabase.from('cm_steps').update({ title: str(f, 'title'), planned_on: str(f, 'planned_on'), stage: str(f, 'stage'), witness: str(f, 'witness') ?? 'none', vendor_id: str(f, 'vendor_id'), owner_id: str(f, 'owner_id') }).eq('id', id).select('id'));
  refresh();
  ok(tx('Saved'), back(f, '/app/completions/weeks'));
}
export async function stepResult(f: FormData) {
  const { supabase } = await requireActive();
  const result = str(f, 'result'), { error } = await supabase.rpc('cm_step_result', { p_id: str(f, 'id'), p_result: result, p_on: str(f, 'on'), p_note: str(f, 'note'), p_next: str(f, 'next') });
  if (error) fail(error.message);
  refresh();
  ok(result === 'pass' ? tx('Passed. One step less before the signature.') : result === 'fail' ? tx('Saved. The step is in the plan again on its new day.') : tx('The result was taken back.'), back(f, '/app/completions/weeks'));
}
export async function removeStep(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, { data: had } = await supabase.from('cm_steps').select('title, system_id').eq('id', id).maybeSingle();
  must(await supabase.from('cm_steps').delete().eq('id', id).select('id'));
  await audit(supabase, user, 'commissioning_step_delete', id, had ?? undefined);
  refresh();
  ok(tx('Deleted'), back(f, '/app/completions/weeks'));
}

// ── The handover file ──
export async function addPapers(f: FormData) {
  const { supabase, user } = await requireActive();
  const project = str(f, 'project_id'), systems = f.getAll('system').map(String), common = { project_id: project, needed_on: str(f, 'needed_on'), vendor_id: str(f, 'vendor_id'), owner_id: str(f, 'owner_id'), stage: str(f, 'stage') ?? 'PAC' };
  if (!project) fail(tx('Choose the project first.'));
  const picks = f.getAll('pick').map((i) => USUAL_PAPERS[Number(i)]).filter(Boolean).map((p) => ({ kind: p.kind, title: p.title, of: p.of })), own = str(f, 'title');
  if (own) picks.push({ kind: (str(f, 'kind') ?? 'other') as (typeof picks)[number]['kind'], title: own, of: systems.length ? 'system' : 'project' });
  if (!picks.length) fail(tx('Tick at least one paper, or write your own.'));
  if (picks.some((p) => p.of === 'system') && !systems.length) fail(tx('Choose the systems these papers belong to.'));
  const had = new Set((await loadPapers(supabase, project!)).map((k) => `${k.system_id ?? ''}|${k.title}`));
  const rows = picks.flatMap((p) => (p.of === 'system' ? systems : [null]).map((system_id) => ({ ...common, system_id, kind: p.kind, title: p.title }))).filter((r) => !had.has(`${r.system_id ?? ''}|${r.title}`));
  if (rows.length) must(await supabase.from('cm_papers').insert(rows).select('id'));
  await audit(supabase, user, 'handover_papers', project!, { n: rows.length });
  refresh();
  ok(rows.length ? tx('{n} papers are on the list.', { n: rows.length }) : tx('These papers are on the list already.'), back(f, `/app/completions/file?p=${project}`));
}
export async function savePaper(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, number = str(f, 'document'), project = str(f, 'project_id');
  if (!str(f, 'title')) fail(tx('Write what the paper is.'));
  const doc = number ? (await supabase.from('dc_documents').select('id').eq('project_id', project).ilike('number', number.replace(/[%_\\]/g, '\\$&')).maybeSingle()).data : null;
  if (number && !doc) fail(tx('There is no document with this number in the project.'));
  must(await supabase.from('cm_papers').update({ title: str(f, 'title'), kind: str(f, 'kind') ?? 'other', needed_on: str(f, 'needed_on'), stage: str(f, 'stage') ?? 'PAC', vendor_id: str(f, 'vendor_id'), owner_id: str(f, 'owner_id'), note: str(f, 'note'), document_id: doc?.id ?? null }).eq('id', id).select('id'));
  refresh();
  ok(tx('Saved'), back(f, '/app/completions/file'));
}
/** The paper came, is accepted, or goes back one step. */
export async function movePaper(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, step = str(f, 'step'), today = todayIst();
  if (step === 'delete') must(await supabase.from('cm_papers').delete().eq('id', id).select('id'));
  else must(await supabase.from('cm_papers').update(step === 'came' ? { received_on: today } : step === 'accept' ? { accepted_on: today } : step === 'open' ? { accepted_on: null } : { received_on: null, accepted_on: null, document_id: null }).eq('id', id).select('id'));
  refresh();
  ok(step === 'delete' ? tx('Deleted') : step === 'came' ? tx('Saved. Now somebody has to check it.') : step === 'accept' ? tx('Accepted. One paper less before the signature.') : tx('Saved'), back(f, '/app/completions/file'));
}

// ── Warranty time ──
export async function saveDefect(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id'), system = str(f, 'system_id'), row = { title: str(f, 'title'), detail: str(f, 'detail'), place: str(f, 'place'), system_id: system, urgent: bool(f, 'urgent'), reported_by: str(f, 'reported_by'), vendor_id: str(f, 'vendor_id'), owner_id: str(f, 'owner_id'), due_on: str(f, 'due_on') };
  if (!row.title || (!id && !str(f, 'project_id'))) fail(tx('Choose the project and write what is broken.'));
  const r = id ? await supabase.from('cm_defects').update(row).eq('id', id).select('id, number').maybeSingle()
    : await supabase.from('cm_defects').insert({ ...row, project_id: str(f, 'project_id'), reported_on: str(f, 'reported_on') ?? todayIst(), status: row.vendor_id ? 'given' : 'open' }).select('id, number').maybeSingle();
  must(r);
  const d = r.data as { id: string; number: string };
  await audit(supabase, user, id ? 'warranty_defect_save' : 'warranty_defect_open', d.id);
  refresh();
  ok(id ? tx('Saved') : tx('{no} opened.', { no: d.number }), back(f, `/app/completions/warranty?id=${d.id}`));
}
export async function moveDefect(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, status = str(f, 'status')!, note = str(f, 'closing_note'), on = str(f, 'on'), day = { given: 'given_on', fixed: 'fixed_on', closed: 'closed_on', refused: 'closed_on' }[status];
  must(await supabase.from('cm_defects').update({ status, ...(note ? { closing_note: note } : {}), ...(day && on ? { [day]: on } : {}), ...(f.has('vendor_id') ? { vendor_id: str(f, 'vendor_id'), owner_id: str(f, 'owner_id'), due_on: str(f, 'due_on') } : {}) }).eq('id', id).select('id'));
  await audit(supabase, user, 'warranty_defect_move', id, { status });
  refresh();
  ok(tx('Saved'), back(f, `/app/completions/warranty?id=${id}`));
}
