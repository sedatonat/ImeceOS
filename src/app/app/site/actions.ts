'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { alone } from '@/lib/approval';
import { str, num } from '@/lib/form';
import { regByKey } from '@/lib/registers';
import { loadEff } from '@/lib/perms';
import { parseCodes, parseWhys } from '@/lib/lessons';
import { todayIst } from '@/lib/day';
import { SITE_TZ, zonedToUtc } from '@/lib/tz';

async function gate(supabase: any, user: any, profile: any, key: string, act: 'create' | 'edit' | 'delete') {
  const eff = await loadEff(supabase, user.id, profile.role);
  if (!eff.can(`saha/${key}`, act)) fail(tx('You do not have permission for this action.'));
  return eff;
}

export async function saveReg(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const r = regByKey(str(f, '_r') ?? '');
  if (!r) fail(tx('No such register.'));
  const eff = await gate(supabase, user, profile, r.key, str(f, '_id') ? 'edit' : 'create');
  const row: Record<string, any> = {};
  for (const fd of r.fields) {
    if (eff.field(`saha/${r.key}`, fd.key) !== 'write') { f.delete(fd.key); continue; } // unauthorised fields are not written
    const v = fd.type === 'num' || fd.type === 'int' ? num(f, fd.key) : fd.type === 'datetime' ? zonedToUtc(str(f, fd.key), SITE_TZ) : str(f, fd.key);
    if (f.has(fd.key)) row[fd.key] = fd.type === 'int' && v !== null ? Math.round(Number(v)) : v;
    if (fd.required && (row[fd.key] === null || row[fd.key] === undefined)) fail(tx('{label} is required.', { label: fd.label }));
  }
  if (r.status && f.has(r.status.key)) row[r.status.key] = str(f, r.status.key);
  const id = str(f, '_id');
  if (!id && r.prefix && !row.number) {
    const y = Number(todayIst().slice(0, 4));
    const { count } = await supabase.from(r.table).select('id', { count: 'exact', head: true }).like('number', `${r.prefix}-${y}-%`);
    row.number = `${r.prefix}-${y}-${String((count ?? 0) + 1).padStart(4, '0')}`;
  }
  if (r.key === 'ncr' && row.status === 'closed' && !row.corrective_action) fail(tx('A corrective action must be entered for closing.'));
  if (r.key === 'hurda' && row.net_kg == null && row.gross_kg != null && row.tare_kg != null) row.net_kg = Number(row.gross_kg) - Number(row.tare_kg);
  if (r.key === 'ders') { // text form fields → text[] and jsonb columns (W3-10)
    if ('category_codes' in row) row.category_codes = parseCodes(row.category_codes);
    if ('whys' in row) row.whys = parseWhys(row.whys);
  }
  if (r.key === 'iklim' && row.status === 'action' && !row.notes) fail(tx('The action taken must be written for an out-of-limit record.'));
  if (r.key === 'ncr' && row.status === 'closed' && !row.closed_date) row.closed_date = todayIst();
  if (r.key === 'arac' && !row.carrier_id && row.vehicle_type !== 'own' && row.status && !['to_order', 'cancelled'].includes(row.status)) fail(tx('A carrier company must be selected for an ordered vehicle (if it is our own vehicle, vehicle type "Own vehicle").'));
  if (!id) for (const k of Object.keys(row)) if (row[k] === null) delete row[k]; // an empty box of a new record is no answer: the column keeps its own start value
  const { data, error } = id ? await supabase.from(r.table).update(row).eq('id', id).select('id').single() : await supabase.from(r.table).insert(row).select('id').single();
  if (error) fail(error.code === '23505' ? tx('This number is already registered.') : error.message);
  revalidatePath(`/app/site/${r.key}`);
  redirect(`/app/site/${r.key}?id=${data!.id}`);
}
export async function setRegStatus(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const r = regByKey(str(f, '_r') ?? '');
  if (!r?.status) fail(tx('No status flow.'));
  await gate(supabase, user, profile, r.key, 'edit');
  const st = str(f, 'to')!;
  if (r.key === 'ncr' && st === 'closed') {
    const { data } = await supabase.from('ncr').select('corrective_action').eq('id', str(f, '_id')!).single();
    if (!data?.corrective_action) fail(tx('A corrective action must be entered for closing.'));
  }
  const need: Record<string, [string, string]> = { talimat: ['response', tx('An answer / the correction made must be written for closing.')], iklim: ['notes', tx('To mark action as taken, write the action taken.')], ders: ['lesson', tx('The lesson field must be filled in for publishing.')], yuruyus: ['closure_note', tx('A closing note (photo) must be entered for closing.')] };
  if (need[r.key] && ['closed', 'submitted', 'action', 'published'].includes(st)) {
    const { data } = await supabase.from(r.table).select(need[r.key][0]).eq('id', str(f, '_id')!).single();
    if (!(data as any)?.[need[r.key][0]]) fail(need[r.key][1]);
  }
  const patch: any = { [r.status.key]: st };
  if (['ncr', 'talimat', 'aksiyon', 'yuruyus'].includes(r.key) && st === 'closed') patch.closed_date = todayIst();
  if (r.key === 'kira' && st === 'returned') patch.returned_date = todayIst();
  if (r.key === 'teslim' && st === 'delivered') patch.handover_date = todayIst();
  if (r.key === 'arac' && st === 'unloaded') patch.unloaded_at = new Date().toISOString();
  const { error } = await supabase.from(r.table).update(patch).eq('id', str(f, '_id')!);
  if (error) fail(error.message);
  revalidatePath(`/app/site/${r.key}`);
}
export async function deleteReg(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const r = regByKey(str(f, '_r') ?? '');
  if (!r) fail(tx('No such register.'));
  await gate(supabase, user, profile, r.key, 'delete');
  const { error } = await supabase.from(r.table).delete().eq('id', str(f, '_id')!);
  if (error) fail(error.code === '23503' ? tx('There are sub-records linked to this record; it cannot be deleted.') : error.message);
  revalidatePath(`/app/site/${r.key}`);
  redirect(`/app/site/${r.key}`);
}
export async function addEqLog(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'equipment_id')!;
  const meter = num(f, 'meter_reading');
  const { error } = await supabase.from('equipment_logs').insert({ equipment_id: id, log_date: str(f, 'log_date'), meter_reading: meter, hours: num(f, 'hours'), idle_hours: num(f, 'idle_hours'), fuel_lt: num(f, 'fuel_lt'), operator: str(f, 'operator'), wps_code: str(f, 'wps_code'), kind: str(f, 'kind') ?? 'usage', notes: str(f, 'notes') });
  if (error) fail(error.message);
  const kind = str(f, 'kind');
  const patch: any = {};
  if (meter !== null) patch.hour_meter = meter;
  if (kind === 'breakdown') patch.status = 'breakdown';
  if (kind === 'service') { patch.status = 'service'; if (meter !== null) patch.next_service_hours = meter + 250; }
  if (Object.keys(patch).length) await supabase.from('equipment').update(patch).eq('id', id);
  revalidatePath('/app/site/ekipman');
}

// Daily site report
export async function saveDaily(f: FormData) {
  const { supabase } = await requireActive();
  const row = { project_id: str(f, 'project_id'), report_date: str(f, 'report_date'), weather: str(f, 'weather'), temp_min: num(f, 'temp_min'), temp_max: num(f, 'temp_max'), wind: str(f, 'wind'), work_stopped_hours: num(f, 'work_stopped_hours') ?? 0, work_done: str(f, 'work_done'), planned_tomorrow: str(f, 'planned_tomorrow'), delays: str(f, 'delays'), incidents: str(f, 'incidents'), visitors: str(f, 'visitors') };
  if (!row.project_id || !row.report_date) fail(tx('Project and date are required.'));
  const id = str(f, '_id');
  const { data, error } = id ? await supabase.from('daily_reports').update(row).eq('id', id).select('id').single() : await supabase.from('daily_reports').insert(row).select('id').single();
  if (error) fail(error.code === '23505' ? tx('A report already exists for this project on this date.') : error.message);
  revalidatePath('/app/site/daily');
  redirect(`/app/site/daily/${data!.id}`);
}
export async function addDailyLine(f: FormData) {
  const { supabase } = await requireActive();
  const report_id = str(f, 'report_id')!;
  const { error } = await supabase.from('daily_report_lines').insert({ report_id, category: str(f, 'category') ?? 'progress', description: str(f, 'description'), qty: num(f, 'qty'), unit: str(f, 'unit'), vendor: str(f, 'vendor'), wps_code: str(f, 'wps_code') });
  if (error) fail(error.message);
  revalidatePath(`/app/site/daily/${report_id}`);
}
export async function delDailyLine(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('daily_report_lines').delete().eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  revalidatePath(`/app/site/daily/${str(f, 'report_id')}`);
}
export async function setDailyStatus(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!, set = async (status: string) => { const { error } = await supabase.from('daily_reports').update({ status }).eq('id', id); if (error) fail(error.message); };
  await set(to);
  // Where nobody else could sign the report off, sending it is enough.
  const done = to === 'submitted' && (await alone(supabase, null, 'saha.daily_reports.change'));
  if (done) await set('approved');
  revalidatePath(`/app/site/daily/${id}`);
  ok(done ? tx('Report signed off. Nobody else signs it here, so sending was enough.') : to === 'submitted' ? tx('Report sent; awaiting approval.') : to === 'approved' ? tx('Report approved.') : tx('Report moved back to draft.'));
}
