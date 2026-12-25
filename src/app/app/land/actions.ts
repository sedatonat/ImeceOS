'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { moneyIn, num, str } from '@/lib/form';
import { HOWS, parseParcels, PROMISES, readKm, SIDES, STATES, USES, type How, type PromiseKind, type Side, type State, type Use } from '@/lib/land';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const refresh = () => revalidatePath('/app/land', 'layout');
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(/duplicate key/.test(r.error.message) ? tx('A parcel with this name is in the list already.') : r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const back = (f: FormData, to: string) => { const v = str(f, 'back'); return v && /^\/app\/land(\/|\?|$)/.test(v) ? v : to; };
const text = <K extends string>(f: FormData, ...keys: K[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)])) as Record<K, string | null>;
const now = () => new Date().toISOString();
/** A kilometre as the pegs say it; refused with an example when it cannot be read. */
function km(f: FormData, k: string): number | null {
  const v = str(f, k), n = readKm(v);
  if (v && n === null) fail(tx('"{v}" is no kilometre. Example: 24+350', { v }));
  return n;
}

// ── Parcels ──
export async function saveParcel(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), project = str(f, 'project_id'), a = km(f, 'km_from'), b = km(f, 'km_to'), area_m2 = num(f, 'area_m2'), owner = str(f, 'owner');
  const row = { ...text(f, 'name', 'place', 'until_on', 'note'), side: str(f, 'side') as Side, used_as: str(f, 'used_as') as Use, how: str(f, 'how') as How, area_m2, km_from: a, km_to: b };
  if (!row.name) fail(tx('Write the name of the parcel.'));
  if (!id && !project) fail(tx('Choose the project.'));
  if (!SIDES.includes(row.side) || !USES.includes(row.used_as) || !HOWS.includes(row.how)) fail(tx('Record not found'));
  if ((a === null) !== (b === null) || (a !== null && a === b)) fail(tx('A stretch needs a beginning and an end.'));
  if (a !== null && b !== null && a > b) { row.km_from = b; row.km_to = a; }
  if (area_m2 !== null && !(area_m2 > 0)) fail(tx('The area is a number of square metres.'));
  const r = await (id ? supabase.from('la_parcels').update({ ...row, updated_by: user.id, updated_at: now() }).eq('id', id).select('id') : supabase.from('la_parcels').insert({ ...row, project_id: project, expected_on: str(f, 'expected_on') }).select('id'));
  must(r);
  const parcel = r.data![0].id as string;
  if (!id && owner) must(await supabase.from('la_owners').insert({ parcel_id: parcel, name: owner, phone: str(f, 'phone') }).select('id'));
  refresh();
  ok(tx('Saved'), `/app/land?${str(f, 'p') ? `p=${str(f, 'p')}&` : ''}id=${parcel}`);
}
export async function dropParcel(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { count } = await supabase.from('la_talks').select('id', { count: 'exact', head: true }).eq('parcel_id', id);
  if (count) fail(tx('Talks are entered for this parcel, so it stays in the list.'));
  must(await supabase.from('la_parcels').delete().eq('id', id).select('id'));
  await audit(supabase, user, 'la_parcel_delete', id, {});
  refresh();
  ok(tx('Deleted.'), back(f, '/app/land'));
}
export async function pasteParcels(f: FormData) {
  const { supabase, user } = await requireActive(), project = str(f, 'project_id'), { rows, skipped, error } = parseParcels(f.get('text')?.toString() ?? '');
  if (!project) fail(tx('Choose the project.'));
  if (error) fail(error);
  const { data, error: e } = await supabase.rpc('la_parcels_save', { p_project: project, p_rows: rows });
  if (e) fail(e.message);
  const r = data as { added: number; changed: number; owners: number };
  await audit(supabase, user, 'la_parcels', project!, r);
  refresh();
  ok([tx('{a} parcels added, {b} brought up to date.', { a: r.added, b: r.changed }), r.owners ? tx('{n} owners entered.', { n: r.owners }) : '', skipped ? tx('{n} rows without a parcel were left out.', { n: skipped }) : ''].filter(Boolean).join(' '), `/app/land?p=${project}`);
}
/** What was said, and what the parcel became with it. */
export async function saveTalk(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, state = str(f, 'state') as State | null;
  if (state && !STATES.includes(state)) fail(tx('Record not found'));
  const { error } = await supabase.rpc('la_talk', { p_parcel: id, p: { ...text(f, 'on', 'kind', 'mood', 'note', 'next_on', 'expected_on', 'free_on'), ...(f.has('until_on') ? text(f, 'until_on') : {}), state, signed: f.getAll('signed').map(String) } });
  if (error) fail(error.message);
  await audit(supabase, user, 'la_talk', id, { state });
  refresh();
  ok(state === 'free' ? tx('Entered. The crew may go in.') : tx('Saved'), back(f, `/app/land?id=${id}`));
}
export async function saveOwner(f: FormData) {
  const { supabase } = await requireActive(), id = str(f, 'id'), parcel = str(f, 'parcel_id')!, row = text(f, 'name', 'phone', 'share', 'signed_on');
  if (!row.name) fail(tx('Write the name of the owner.'));
  must(await (id ? supabase.from('la_owners').update(row).eq('id', id).select('id') : supabase.from('la_owners').insert({ ...row, parcel_id: parcel }).select('id')));
  refresh();
  ok(tx('Saved'), back(f, `/app/land?id=${parcel}`));
}
export async function dropOwner(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('la_owners').delete().eq('id', str(f, 'id')!).select('id'));
  refresh();
  ok(tx('Deleted.'), back(f, '/app/land'));
}

// ── Crews on the way ──
export async function saveFront(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), project = str(f, 'project_id'), a = km(f, 'km_from'), b = km(f, 'km_to'), per_day = num(f, 'per_day'), row = { ...text(f, 'name', 'begins_on', 'note'), km_from: a, km_to: b, per_day };
  if (!row.name) fail(tx('Write which crew it is.'));
  if (!id && !project) fail(tx('Choose the project.'));
  if (a === null || b === null || a === b) fail(tx('A stretch needs a beginning and an end.'));
  if (!row.begins_on) fail(tx('Enter the first day.'));
  if (!per_day || !(per_day > 0 && per_day <= 20000)) fail(tx('Enter how many metres it does in a day.'));
  const { data: old } = id ? await supabase.from('la_fronts').select('at_km').eq('id', id).maybeSingle() : { data: null }, at = old?.at_km === null || old?.at_km === undefined ? null : Number(old.at_km);
  const reset = at !== null && (at < Math.min(a!, b!) || at > Math.max(a!, b!)) ? { at_km: null, at_on: null } : {}; // the reported place lies outside the new stretch
  const r = await (id ? supabase.from('la_fronts').update({ ...row, ...reset, updated_by: user.id, updated_at: now() }).eq('id', id).select('id') : supabase.from('la_fronts').insert({ ...row, project_id: project }).select('id'));
  must(r);
  refresh();
  ok(tx('Saved'), `/app/land?${str(f, 'p') ? `p=${str(f, 'p')}&` : ''}crew=${r.data![0].id}`);
}
/** Where the crew stands this evening. */
export async function reportFront(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, at = km(f, 'at_km'), on = str(f, 'at_on'), { data: x } = await supabase.from('la_fronts').select('km_from, km_to').eq('id', id).maybeSingle();
  if (!x) fail(tx('Record not found'));
  if (at === null || !on) fail(tx('Enter the kilometre and the day.'));
  const lo = Math.min(Number(x!.km_from), Number(x!.km_to)), hi = Math.max(Number(x!.km_from), Number(x!.km_to));
  if (at! < lo || at! > hi) fail(tx('This crew works between {a} and {b}.', { a: String(lo), b: String(hi) }));
  must(await supabase.from('la_fronts').update({ at_km: at, at_on: on, updated_by: user.id, updated_at: now() }).eq('id', id).select('id'));
  refresh();
  ok(tx('Saved'), back(f, `/app/land?crew=${id}`));
}
export async function closeFront(f: FormData) {
  const { supabase, user } = await requireActive(), on = str(f, 'on');
  must(await supabase.from('la_fronts').update({ closed_on: on, updated_by: user.id, updated_at: now() }).eq('id', str(f, 'id')!).select('id'));
  refresh();
  ok(on ? tx('This crew no longer waits for land.') : tx('The crew is on its way again.'), back(f, '/app/land'));
}
export async function dropFront(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  must(await supabase.from('la_fronts').delete().eq('id', id).select('id'));
  await audit(supabase, user, 'la_front_delete', id, {});
  refresh();
  ok(tx('Deleted.'), back(f, '/app/land'));
}

// ── Promises ──
export async function saveVow(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), kind = str(f, 'kind') as PromiseKind, amount = moneyIn(f, 'amount'), name = str(f, 'parcel'), row = { ...text(f, 'what', 'due_on', 'who'), kind, amount, currency: amount ? str(f, 'currency') : null }, given = str(f, 'parcel_id'), complaint = str(f, 'complaint_id'), project = str(f, 'project_id');
  if (!row.what || !PROMISES.includes(kind)) fail(tx('Write what was promised.'));
  if (amount !== null && !(amount > 0)) fail(tx('The amount has to be above zero.'));
  if (kind === 'pay' && !amount) fail(tx('Enter the amount of the payment.'));
  if (id) must(await supabase.from('la_promises').update({ ...row, updated_by: user.id, updated_at: now() }).eq('id', id).select('id'));
  else {
    if (!project) fail(tx('Choose the project.'));
    let parcel = given;
    if (!parcel && name) {
      const { data } = await supabase.from('la_parcels').select('id').eq('project_id', project!).ilike('name', name.replace(/[%_\\]/g, '\\$&')).order('id').limit(1);
      if (!data?.length) fail(tx('Parcel {n} is not in the list of this project.', { n: name }));
      parcel = data![0].id;
    }
    must(await supabase.from('la_promises').insert({ ...row, project_id: project, parcel_id: parcel, complaint_id: complaint }).select('id'));
  }
  refresh();
  ok(tx('Saved'), back(f, '/app/land/promises'));
}
export async function keptVow(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, { error } = await supabase.rpc('la_promise_done', { p_id: id, p_on: str(f, 'on'), p_note: str(f, 'note') });
  if (error) fail(error.message);
  await audit(supabase, user, 'la_promise_done', id);
  refresh();
  ok(tx('Entered as kept.'), back(f, '/app/land/promises'));
}
export async function openVow(f: FormData) {
  const { supabase, user } = await requireActive();
  must(await supabase.from('la_promises').update({ done_on: null, done_note: null, updated_by: user.id, updated_at: now() }).eq('id', str(f, 'id')!).select('id'));
  refresh();
  ok(tx('The promise is open again.'), back(f, '/app/land/promises'));
}
export async function dropVow(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!;
  must(await supabase.from('la_promises').delete().eq('id', id).select('id'));
  await audit(supabase, user, 'la_promise_delete', id, {});
  refresh();
  ok(tx('Deleted.'), back(f, '/app/land/promises'));
}

// ── Complaints ──
export async function saveComplaint(f: FormData) {
  const { supabase, user } = await requireActive(), at = km(f, 'km'), name = str(f, 'parcel'), id = str(f, 'id'), project = id ? ((await supabase.from('la_complaints').select('project_id').eq('id', id).maybeSingle()).data?.project_id as string | undefined) : str(f, 'project_id');
  if (!project) fail(id ? tx('Record not found') : tx('Choose the project.'));
  let parcel: string | null = null;
  if (name) {
    const { data } = await supabase.from('la_parcels').select('id').eq('project_id', project!).ilike('name', name.replace(/[%_\\]/g, '\\$&')).order('id').limit(1);
    if (!data?.length) fail(tx('Parcel {n} is not in the list of this project.', { n: name }));
    parcel = data![0].id;
  }
  const { data, error } = await supabase.rpc('la_complaint_save', { p: { ...text(f, 'id', 'on', 'person', 'phone', 'place', 'kind', 'what', 'answer_by', 'owner_id'), project_id: project, parcel_id: parcel, km: at } });
  if (error) fail(error.message);
  await audit(supabase, user, 'la_complaint_save', data as string);
  refresh();
  ok(tx('Saved'), `/app/land/complaints?${str(f, 'p') ? `p=${str(f, 'p')}&` : ''}id=${data}`);
}
export async function stepComplaint(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, kind = str(f, 'kind'), { error } = await supabase.rpc('la_complaint_step', { p_id: id, p: text(f, 'kind', 'on', 'note', 'answer_by') });
  if (error) fail(error.message);
  await audit(supabase, user, 'la_complaint_step', id, { kind });
  refresh();
  ok(kind === 'answered' ? tx('Entered as answered.') : kind === 'closed' ? tx('Closed.') : kind === 'again' ? tx('It is open again.') : tx('Saved'), back(f, `/app/land/complaints?id=${id}`));
}
