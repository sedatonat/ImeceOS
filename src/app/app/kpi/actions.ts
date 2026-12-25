'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { computeKpis } from '@/lib/kpi';
import { tx } from '@/lib/tx';

export async function freezeMonth(f: FormData) {
  const { supabase } = await requireActive();
  const pid = str(f, 'project_id')!, period = str(f, 'period')!;
  if (period === 'all') fail(tx('Freezing is done for one month.'));
  const { data: prj } = await supabase.from('projects').select('job_no').eq('id', pid).single();
  const { data: defs } = await supabase.from('kpi_definitions').select('code, version');
  const k = await computeKpis(supabase, pid, prj!.job_no, period);
  const rows = Object.values(k).map((r) => ({ project_id: pid, period, kpi_code: r.code, version: defs?.find((d) => d.code === r.code)?.version ?? 1, num_count: r.num_count, den_count: r.den_count, num_amount: r.num_amount, den_amount: r.den_amount, detail: r.items.map((i) => ({ id: i.ref_id, l: i.label, a: Math.round(i.amount), ok: i.ok })), frozen_at: new Date().toISOString() }));
  const { error } = await supabase.from('kpi_snapshots').upsert(rows, { onConflict: 'project_id,period,kpi_code' });
  if (error) fail(error.message);
  revalidatePath('/app/kpi');
}
export async function addKpiNote(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('kpi_notes').insert({ project_id: str(f, 'project_id'), period: str(f, 'period'), kpi_code: str(f, 'kpi_code'), ref_type: str(f, 'ref_type'), ref_id: str(f, 'ref_id'), ref_label: str(f, 'ref_label'), kind: str(f, 'kind') ?? 'explanation', reason_code: str(f, 'reason_code'), body: str(f, 'body') });
  if (error) fail(error.message);
  revalidatePath('/app/kpi');
}
export async function decideKpiNote(f: FormData) {
  const { supabase, user } = await requireActive();
  const { error } = await supabase.from('kpi_notes').update({ status: str(f, 'to'), decided_by: user.id, decided_at: new Date().toISOString() }).eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  revalidatePath('/app/kpi');
}
export async function saveKpiDef(f: FormData) {
  const { supabase, profile } = await requireActive();
  if (profile.role !== 'admin' && profile.role !== 'manager') fail(tx('An admin can change the KPI definition.'));
  const code = str(f, 'code')!;
  const { data: cur } = await supabase.from('kpi_definitions').select('formula, version').eq('code', code).single();
  const formula = str(f, 'formula')!;
  const changed = cur && cur.formula !== formula;
  if (changed && !str(f, 'reason')) fail(tx('Enter a reason for a formula change (goes into the version history).'));
  const row = { name: str(f, 'name'), formula, source: str(f, 'source'), weighting: str(f, 'weighting'), overlap_note: str(f, 'overlap_note'), target_pct: num(f, 'target_pct'), weight: num(f, 'weight') ?? 1, active: f.get('active') === 'on', notes: str(f, 'notes'), version: changed ? cur!.version + 1 : cur!.version, updated_at: new Date().toISOString() };
  if (changed) await supabase.from('kpi_definition_history').insert({ code, version: cur!.version, formula: cur!.formula, reason: str(f, 'reason') });
  const { error } = await supabase.from('kpi_definitions').update(row).eq('code', code);
  if (error) fail(error.message);
  revalidatePath('/app/kpi/glossary'); revalidatePath('/app/kpi');
}
/** KPI target per organisation (the database allows only holders of procurement.kpi_targets.manage). */
export async function saveKpiTarget(f: FormData) {
  const { supabase } = await requireActive();
  const code = str(f, 'code')!; const target = num(f, 'target');
  if (target === null || target === undefined) fail(tx('Enter a target value.'));
  const { data: cur } = await supabase.from('kpi_targets').select('id').eq('code', code).maybeSingle();
  const row = { code, target, direction: str(f, 'direction') === 'lower' ? 'lower' : 'higher', amber_band: num(f, 'amber_band') ?? 10, owner: str(f, 'owner') || null, kind: str(f, 'kind') === 'leading' ? 'leading' : 'lagging', min_n: Math.max(0, Math.round(num(f, 'min_n') ?? 5)), updated_at: new Date().toISOString() };
  const { error } = cur ? await supabase.from('kpi_targets').update(row).eq('id', cur.id) : await supabase.from('kpi_targets').insert(row);
  if (error) fail(error.message);
  revalidatePath('/app/kpi');
}
