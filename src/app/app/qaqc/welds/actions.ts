'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { todayIst } from '@/lib/supply-chain-server';
import { tx } from '@/lib/tx';
import { parseWelds } from '@/lib/welds';

const PAGE = '/app/qaqc/welds';
const refresh = () => { revalidatePath(PAGE); revalidatePath('/app/completions', 'layout'); };
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const back = (f: FormData) => { const v = str(f, 'back'); return v?.startsWith(PAGE) ? v : PAGE; };

export async function pasteWelds(f: FormData) {
  const { supabase, user } = await requireActive();
  const project = str(f, 'project_id');
  if (!project) fail(tx('Choose the project first.'));
  const { rows, skipped, error } = parseWelds(f.get('text')?.toString() ?? '');
  if (error) fail(error);
  const { data, error: e } = await supabase.rpc('qc_add_welds', { p_project: project, p_rows: rows });
  if (e) fail(e.message);
  const n = data as { added: number; changed: number; unknown: string[] };
  await audit(supabase, user, 'weld_list', project!, { added: n.added, changed: n.changed });
  refresh();
  ok([tx('{a} new joints, {b} known ones brought up to date.', { a: n.added, b: n.changed }), skipped ? tx('{n} rows without a joint number were left out.', { n: skipped }) : '', n.unknown.length ? tx('Not known here, left empty: {names}', { names: n.unknown.slice(0, 8).join(', ') }) : ''].filter(Boolean).join(' '), `${PAGE}?p=${project}&t=joints`);
}
export async function saveWeld(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), welded = str(f, 'welded_on'), row = { line: str(f, 'line'), number: str(f, 'number'), kind: str(f, 'kind') ?? 'butt', size_inch: num(f, 'size_inch'), thick_mm: num(f, 'thick_mm'), material: str(f, 'material'), wps: str(f, 'wps'), class_id: str(f, 'class_id'), system_id: str(f, 'system_id'), welder_id: str(f, 'welder_id'), welded_on: welded, ...(welded ? {} : { visual: null, visual_on: null }) };
  if (!row.line || !row.number) fail(tx('Write the line and the joint number.'));
  if (welded && welded > todayIst()) fail(tx('The day cannot be in the future.'));
  must(id ? await supabase.from('qc_welds').update(row).eq('id', id).select('id') : await supabase.from('qc_welds').insert({ ...row, project_id: str(f, 'project_id') }).select('id'));
  refresh();
  ok(tx('Saved'), back(f));
}
/** What the eye found, on one joint or on all that were ticked. */
export async function lookedAt(f: FormData) {
  const { supabase } = await requireActive();
  const ids = f.getAll('id').map(String), good = str(f, 'visual') !== 'fail';
  if (!ids.length) fail(tx('Tick at least one joint.'));
  must(await supabase.from('qc_welds').update({ visual: good ? 'pass' : 'fail', visual_on: str(f, 'on') ?? todayIst(), ...(str(f, 'note') ? { note: str(f, 'note') } : {}) }).in('id', ids).select('id'));
  refresh();
  ok(good ? tx('Saved') : tx('Saved. The joint waits for its repair.'), back(f));
}
export async function repaired(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('qc_weld_repair', { p_id: str(f, 'id'), p_on: str(f, 'on'), p_welder: str(f, 'welder_id') });
  if (error) fail(error.message);
  refresh();
  ok(tx('Saved. The joint has to be looked at again.'), back(f));
}
/** One report of the test firm: many joints, one day, one number. */
export async function saveReport(f: FormData) {
  const { supabase, user } = await requireActive();
  const report = str(f, 'report_no'), method = str(f, 'method'), day = str(f, 'tested_on') ?? todayIst();
  const rows = [...f.keys()].filter((k) => k.startsWith('r_') && str(f, k)).map((k) => { const id = k.slice(2), result = str(f, k)!; return { weld_id: id, method, tested_on: day, result, defect: result === 'fail' ? str(f, `d_${id}`) : null, report_no: report }; });
  if (!rows.length) fail(tx('Choose a result for at least one joint.'));
  must(await supabase.from('qc_weld_tests').insert(rows).select('id'));
  const bad = rows.filter((r) => r.result === 'fail').length;
  await audit(supabase, user, 'weld_report', report ?? day, { joints: rows.length, failed: bad });
  refresh();
  ok(bad ? tx('{n} joints saved, {b} failed. For each of them more joints of the same welder have to be tested.', { n: rows.length, b: bad }) : tx('{n} joints saved, all passed.', { n: rows.length }), back(f));
}
export async function removeTest(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  must(await supabase.from('qc_weld_tests').delete().eq('id', id).select('id'));
  await audit(supabase, user, 'weld_test_delete', id);
  refresh();
  ok(tx('Deleted'), back(f));
}
export async function saveWelder(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), row = { stamp: str(f, 'stamp')?.toUpperCase(), name: str(f, 'name'), vendor_id: str(f, 'vendor_id'), methods: str(f, 'methods'), cert_no: str(f, 'cert_no'), cert_until: str(f, 'cert_until'), active: f.get('gone') !== 'on' };
  if (!row.stamp || !row.name) fail(tx('Write the stamp and the name of the welder.'));
  must(id ? await supabase.from('qc_welders').update(row).eq('id', id).select('id') : await supabase.from('qc_welders').insert(row).select('id'));
  refresh();
  ok(tx('Saved'), back(f));
}
export async function saveClass(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), pct = num(f, 'pct'), extra = num(f, 'extra'), row = { code: str(f, 'code'), name: str(f, 'name'), method: str(f, 'method') ?? 'RT', pct, extra: extra ?? 2 };
  if (!row.code || pct === null || !(pct >= 0 && pct <= 100)) fail(tx('Write a code and a share between 0 and 100.'));
  must(id ? await supabase.from('qc_weld_classes').update(row).eq('id', id).select('id') : await supabase.from('qc_weld_classes').insert({ ...row, project_id: str(f, 'project_id') }).select('id'));
  refresh();
  ok(tx('Saved'), back(f));
}
