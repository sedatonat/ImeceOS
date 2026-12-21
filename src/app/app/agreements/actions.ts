'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str, num, bool } from '@/lib/form';
import { tx } from '@/lib/tx';

const HEAD = ['project_id', 'vendor_id', 'title', 'description', 'commodity', 'originator', 'incoterm_code', 'country', 'city', 'delivery_location', 'delivery_address', 'start_date', 'end_date', 'currency', 'payment_terms', 'remarks'];
const ITEM = ['description', 'unit', 'category_code', 'material_type', 'stock_code', 'third_party_code', 'brand', 'model', 'notes'];
const pick = (f: FormData, keys: string[]) => Object.fromEntries(keys.filter((k) => f.has(k)).map((k) => [k, str(f, k)]));
const headOf = (f: FormData) => ({ ...pick(f, HEAD), is_confidential: bool(f, 'is_confidential'), currency: str(f, 'currency') ?? 'TRY' });
const NOT_SAVED = () => tx('The record was not saved: you may not have permission.');

export async function createBa(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = crypto.randomUUID();
  // No returning clause: a confidential agreement of another originator would not be readable by the writer.
  const { error } = await supabase.from('ba').insert({ id, ...headOf(f), originator: str(f, 'originator') ?? user.id });
  if (error) fail(error.message);
  const projects = f.getAll('registered').map(String).filter(Boolean);
  if (projects.length) {
    const { error: pe } = await supabase.from('ba_projects').insert(projects.map((project_id) => ({ ba_id: id, project_id })));
    if (pe) fail(pe.message);
  }
  await audit(supabase, user, 'create_ba', str(f, 'title') ?? id);
  redirect(`/app/agreements/${id}`);
}

export async function updateBa(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data, error } = await supabase.from('ba').update(headOf(f)).eq('id', id).select('number');
  if (error) fail(error.message);
  if (!data?.length) fail(NOT_SAVED());
  const want = new Set(f.getAll('registered').map(String).filter(Boolean));
  const { data: have } = await supabase.from('ba_projects').select('project_id').eq('ba_id', id);
  const gone = (have ?? []).map((x) => x.project_id).filter((p) => !want.has(p));
  const add = Array.from(want).filter((p) => !(have ?? []).some((x) => x.project_id === p));
  if (gone.length) { const { error: e } = await supabase.from('ba_projects').delete().eq('ba_id', id).in('project_id', gone); if (e) fail(e.message); }
  if (add.length) { const { error: e } = await supabase.from('ba_projects').insert(add.map((project_id) => ({ ba_id: id, project_id }))); if (e) fail(e.message); }
  await audit(supabase, user, 'update_ba', data[0].number);
  revalidatePath(`/app/agreements/${id}`);
  ok(tx('Agreement saved.'));
}

export async function setBaStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, status = str(f, 'status')!;
  const patch: any = { status };
  if (status === 'draft') {
    const { data: a } = await supabase.from('ba').select('status, rev').eq('id', id).single();
    if (a?.status === 'approved') patch.rev = a.rev + 1;
  }
  const { data, error } = await supabase.from('ba').update(patch).eq('id', id).select('number');
  if (error) fail(error.message);
  if (!data?.length) fail(NOT_SAVED());
  await audit(supabase, user, `ba_${status}`, data[0].number);
  revalidatePath(`/app/agreements/${id}`);
  ok(tx('Status changed.'));
}

export async function saveBaItem(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), ba_id = str(f, 'ba_id')!;
  const row: any = { ...pick(f, ITEM), unit: str(f, 'unit') ?? 'EA', qty: num(f, 'qty') };
  if (f.has('unit_price')) row.unit_price = num(f, 'unit_price');
  let error;
  if (id) ({ error } = await supabase.from('ba_items').update(row).eq('id', id).eq('ba_id', ba_id));
  else {
    const { data: last } = await supabase.from('ba_items_r').select('item_no').eq('ba_id', ba_id).order('item_no', { ascending: false }).limit(1).maybeSingle();
    ({ error } = await supabase.from('ba_items').insert({ ...row, ba_id, item_no: num(f, 'item_no') ?? Math.floor(Number(last?.item_no ?? 0)) + 1 }));
  }
  if (error) fail(error.message);
  revalidatePath(`/app/agreements/${ba_id}`);
  ok(tx('Line saved.'));
}

export async function removeBaItem(f: FormData) {
  const { supabase } = await requireActive();
  const ba_id = str(f, 'ba_id')!;
  const { error } = await supabase.from('ba_items').delete().eq('id', str(f, 'id')!).eq('ba_id', ba_id);
  if (error) fail(error.message);
  revalidatePath(`/app/agreements/${ba_id}`);
}

export async function requestRegistration(f: FormData) {
  const { supabase, user } = await requireActive();
  const { error } = await supabase.from('ba_requests').insert({ ba_id: str(f, 'ba_id'), project_id: str(f, 'project_id'), reason: str(f, 'reason') });
  if (error?.code === '23505') fail(tx('A request of this project is already waiting.'));
  if (error) fail(error.message);
  await audit(supabase, user, 'ba_request', str(f, 'ba_id')!);
  ok(tx('Registration requested.'), '/app/agreements/requests?dir=out');
}

export async function decideRegistration(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, status = str(f, 'status')!;
  const patch: any = { status };
  if (str(f, 'reason')) patch.reason = str(f, 'reason');
  const { data, error } = await supabase.from('ba_requests').update(patch).eq('id', id).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(NOT_SAVED());
  await audit(supabase, user, `ba_request_${status}`, id);
  revalidatePath('/app/agreements/requests');
  ok(tx('Decision saved.'));
}
