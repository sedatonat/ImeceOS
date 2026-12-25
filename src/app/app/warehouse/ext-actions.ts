'use server';
import { tx } from '@/lib/tx';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fetchAll } from '@/lib/fetch-all';
import { str, num } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { fileLang, notNumber, parseNumber } from '@/lib/number';
import { parseSheet } from '@/lib/sheet';
import { RESERVE_SHEET } from '@/lib/reserve-sheet';
import { todayIst } from '@/lib/day';

const today = () => todayIst();
const backDated = (f: FormData, date: string) => { if (date < today() && !str(f, 'date_reason')) fail(tx('Enter a reason for a back-dated document.')); };

/** New reserve with every field of the form; without a purchase order. */
export async function createReserve(f: FormData) {
  const { supabase, user } = await requireActive();
  const groups = f.getAll('group_codes').map(String).filter(Boolean);
  const rec: Record<string, any> = { description: str(f, 'description'), qty: num(f, 'qty') ?? 0, unit: str(f, 'unit') ?? 'EA', group_codes: groups.length ? groups : null };
  for (const k of ['project_id', 'vendor_id', 'buyer', 'currency', 'notes', 'stock_code', 'item_code', 'third_party_code', 'category_code', 'material_type', 'equipment_brand', 'classification_1', 'classification_2', 'supplier_name', 'tag_no', 'manufacturer', 'drawing_no', 'supplier_part_no', 'info1', 'info2', 'info3', 'info4', 'official_unit']) rec[k] = str(f, k);
  rec.unit_price = num(f, 'unit_price'); rec.official_qty = num(f, 'official_qty');
  const { data, error } = await supabase.from('inventory_items').insert(rec).select('id').single();
  if (error) fail(error.message);
  await audit(supabase, user, 'reserve_create', data.id);
  redirect(`/app/warehouse/envanter/${data.id}`);
}

/** Many reserves from a spreadsheet saved as CSV. Every row is checked first; with any error nothing is loaded. */
export async function uploadReserves(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const { data: may } = await supabase.rpc('has_perm', { p_org: org, p_key: 'warehouse.inventory_items.import' });
  if (!may) fail(tx('You do not have permission for this action.'));
  const file = f.get('file') as File | null;
  if (!file || !file.size) fail(tx('Select a file.'));
  const text = await file.text(), lang = fileLang(text), rows = parseSheet(text).slice(1);
  if (!rows.length) fail(tx('No rows to upload were found.'));
  if (rows.length > 2000) fail(tx('At most 2000 rows can be uploaded at once.'));
  const [{ data: projects }, { data: every }] = await Promise.all([supabase.from('projects').select('id, job_no'), fetchAll<{ id: string; name: string; status: string }>(() => supabase.from('vendors').select('id, name, status').neq('status', 'merged'))]);
  const vendors = every.sort((a, b) => Number(a.status === 'candidate') - Number(b.status === 'candidate'));   // our own vendors before the candidates of the same name
  const { data: people } = await supabase.from('profiles').select('id, email');
  const errors: string[] = [];
  const records = rows.map((r, i) => {
    const rec: Record<string, any> = {};
    const bad = (m: string) => errors.push(tx('Row {n}: {errors}', { n: i + 2, errors: m }));
    RESERVE_SHEET.forEach(([key, label], j) => {
      const v = (r[j] ?? '').trim();
      if (!v) { if (key === 'description' || key === 'qty') bad(tx('{field} is required.', { field: tx(label) })); return; }
      if (['qty', 'unit_price', 'official_qty'].includes(key)) { const n = parseNumber(v, lang); if (n !== null && n >= 0) rec[key] = n; else bad(`${tx(label)}: ${notNumber(v)}`); }
      else if (key === 'job_no') { const p = (projects ?? []).find((x) => x.job_no === v); if (p) rec.project_id = p.id; else bad(tx('Unknown project: {name}', { name: v })); }
      else if (key === 'vendor') { const p = (vendors ?? []).find((x) => x.name.toLocaleLowerCase('tr') === v.toLocaleLowerCase('tr')); if (p) rec.vendor_id = p.id; else bad(tx('Unknown vendor: {name}', { name: v })); }
      else if (key === 'buyer_email') { const p = (people ?? []).find((x) => x.email?.toLowerCase() === v.toLowerCase()); if (p) rec.buyer = p.id; else bad(tx('Unknown user: {name}', { name: v })); }
      else if (key === 'group_codes') rec.group_codes = v.split('|').map((x) => x.trim().toUpperCase()).filter(Boolean);
      else rec[key] = ['unit', 'official_unit', 'currency'].includes(key) ? v.toUpperCase() : v;
    });
    rec.unit ??= 'EA';
    return rec;
  });
  if (errors.length) fail(`${tx('Errors in {n} rows, nothing was loaded.', { n: errors.length })} ${errors.slice(0, 8).join(' | ')}`);
  // One statement: the database takes all rows or none. Every row carries the same keys.
  const keys = Array.from(new Set(records.flatMap((r) => Object.keys(r))));
  const { error } = await supabase.from('inventory_items').insert(records.map((r) => Object.fromEntries(keys.map((k) => [k, r[k] ?? null]))));
  if (error) fail(error.message);
  await audit(supabase, user, 'reserve_import', 'inventory_items', { rows: records.length });
  ok(tx('{n} reserves added.', { n: records.length }), '/app/warehouse/reserves');
}

export async function reorganize(f: FormData) {
  const { supabase, user } = await requireActive();
  const lines = f.getAll('k').map(String).map((k) => {
    const [item, warehouse, location] = k.split('|');
    return { item, warehouse, location, to_location: str(f, 'tl_' + k) ?? location, qty: num(f, 'q_' + k), to_lot_no: str(f, 'lot_' + k), to_expiry_date: str(f, 'exp_' + k) };
  });
  if (!lines.length) fail(tx('Select at least one stock line.'));
  const { data, error } = await supabase.rpc('reorganize_stock', { p_lines: lines });
  if (error) fail(error.message);
  await audit(supabase, user, 'reorganize', 'stock', { lines: data });
  ok(tx('{n} stock lines moved.', { n: Number(data) }));
}

export async function transferDebit(f: FormData) {
  const { supabase, user } = await requireActive();
  const date = str(f, 'date') ?? today();
  backDated(f, date);
  const lines = f.getAll('ref').map(String).map((ref) => ({ ref, qty: num(f, 'q_' + ref) }));
  const doc = Object.fromEntries(['from_user', 'to_user', 'issued_by', 'notes', 'project_id', 'date_reason'].map((k) => [k, str(f, k)]));
  const { data, error } = await supabase.rpc('debit_transfer', { p_doc: { ...doc, date }, p_lines: lines });
  if (error) fail(error.message);
  const made = (data as { id: string; number: string }[])[0];
  await audit(supabase, user, 'debit_transfer', made.number);
  redirect(`/app/warehouse/${made.id}`);
}

export async function createProjectTransfer(f: FormData) {
  const { supabase, user } = await requireActive();
  const date = str(f, 'date') ?? today();
  backDated(f, date);
  const lines = f.getAll('k').map(String).map((k) => { const [item, location] = k.split('|'); return { item, location, qty: num(f, 'q_' + k) }; });
  if (!lines.length) fail(tx('Select at least one stock line.'));
  const doc = Object.fromEntries(['from_project', 'to_project', 'warehouse', 'requested_by', 'issued_by', 'date_reason'].map((k) => [k, str(f, k)]));
  const { data, error } = await supabase.rpc('new_project_transfer', { p_doc: { ...doc, date }, p_lines: lines });
  if (error) fail(error.message);
  const made = (data as { id: string; number: string }[])[0];
  await audit(supabase, user, 'project_transfer', made.number);
  redirect(`/app/warehouse/project-transfers/${made.id}`);
}

export async function decideProjectTransfer(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, decision = str(f, 'decision')!;
  if (decision === 'rejected' && !str(f, 'note')) fail(tx('Enter a reason for the rejection.'));
  const { error } = await supabase.rpc('decide_project_transfer', { p_id: id, p_decision: decision, p_warehouse: str(f, 'warehouse_id'), p_location: str(f, 'location_id'), p_note: str(f, 'note') });
  if (error) fail(error.message);
  await audit(supabase, user, `project_transfer_${decision}`, id);
  revalidatePath(`/app/warehouse/project-transfers/${id}`);
}

export async function saveTank(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), location_id = str(f, 'location_id');
  const row: Record<string, any> = { name: str(f, 'name'), unit: str(f, 'unit') ?? 'LT', capacity: num(f, 'capacity'), min_level: num(f, 'min_level') ?? 0 };
  if (!id) {
    const { data: l } = await supabase.from('locations').select('warehouse_id').eq('id', location_id!).maybeSingle();
    Object.assign(row, { location_id, warehouse_id: l?.warehouse_id });
  }
  const res = id ? await supabase.from('liquid_tanks').update(row).eq('id', id).select('id') : await supabase.from('liquid_tanks').insert(row).select('id');
  if (res.error) fail(res.error.message);
  if (!res.data?.length) fail(tx('You do not have permission for this action.'));
  revalidatePath('/app/warehouse/tanks');
}

export async function deleteTank(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('liquid_tanks').delete().eq('id', str(f, 'id')!).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('You do not have permission for this action.'));
  revalidatePath('/app/warehouse/tanks');
}
