'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { MASTERS } from '@/lib/master';
import { readNumber } from '@/lib/form-number';
import { fileLang } from '@/lib/number';
import { SHEETS, parseSheet, readSheet } from '@/lib/sheet';
import { codesFromSite } from '@/lib/material-sheet';
import { orgPath } from '@/lib/storage-path';
import { fillSiteInfo } from '@/lib/site-code';
import { tx } from '@/lib/tx';

/** A saved or removed row closes its form: back to the list it was opened from. */
function toList(f: FormData) {
  const back = f.get('_back')?.toString();
  if (back?.startsWith('/app/master-data?')) redirect(back);
}

export async function saveMaster(f: FormData) {
  const { supabase, user } = await requireActive();
  const m = MASTERS.find((x) => x.key === f.get('_m'));
  if (!m) fail(tx('No such table.'));
  const row: Record<string, any> = {};
  for (const fd of m.fields) {
    const v = f.get(fd.key)?.toString().trim() ?? '';
    if (fd.type === 'bool') row[fd.key] = f.get(fd.key) === 'on';
    else if (fd.type === 'multi') { const all = f.getAll(fd.key).map(String).filter(Boolean); row[fd.key] = all.length ? all : null; }
    else if (fd.type === 'image') {
      // No file chosen: keep what is stored.
      const file = f.get(fd.key) as File | null;
      if (file && file.size) {
        if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 200_000) fail(tx('The logo must be a PNG, JPEG, WEBP or GIF picture of at most 200 KB.'));
        row[fd.key] = `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString('base64')}`;
      }
      continue;
    } else if (fd.type === 'num') row[fd.key] = readNumber(v);
    else row[fd.key] = v === '' ? null : fd.key === 'code' ? v.toUpperCase() : v;
    if (fd.required && (row[fd.key] === null || row[fd.key] === '')) fail(tx('{field} is required.', { field: fd.label }));
  }
  const id = f.get('_id')?.toString();
  // Rows are found by their id, or by their code; a new row is inserted (an existing code is updated).
  const code = f.get('_code')?.toString();
  if (m.key === 'stok') {
    if (!code) fail(tx('A new stock code comes only from malzemekodu.com.')); // saveRequestedCode writes it
    delete row.code; // the code itself never changes
  }
  const { error, data } = id ? await supabase.from(m.table).update(row).eq('id', id).select('*')
    : code ? await supabase.from(m.table).update(row).eq(m.pk[0], code).select('*')
    : await supabase.from(m.table).upsert(row).select('*');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('The record was not saved: you may not have permission.'));
  await audit(supabase, user, 'master_save', m.table, { ...row, logo: undefined });
  revalidatePath('/app/master-data');
  toList(f);
}
export async function deleteMaster(f: FormData) {
  const { supabase, user } = await requireActive();
  const m = MASTERS.find((x) => x.key === f.get('_m'));
  if (!m) fail(tx('No such table.'));
  let q: any = supabase.from(m.table).delete();
  for (const k of m.pk) q = q.eq(k, f.get('_pk_' + k)?.toString());
  const { error } = await q;
  if (error) fail(error.code === '23503' ? tx('This record is used by other records and cannot be deleted. Close or deactivate it.') : error.message);
  await audit(supabase, user, 'master_delete', m.table);
  revalidatePath('/app/master-data');
  toList(f);
}

async function need(supabase: Awaited<ReturnType<typeof requireActive>>['supabase'], key: string) {
  const { data: org } = await supabase.rpc('current_org');
  const { data } = await supabase.rpc('has_perm', { p_org: org, p_key: key });
  if (!data) fail(tx('You do not have permission for this action.'));
}

/** Materials ticked in the list: delete them. */
export async function deleteMaterials(f: FormData) {
  const { supabase, user } = await requireActive();
  await need(supabase, 'anaveri.stock_codes.delete');
  const codes = f.getAll('sel').map(String);
  if (!codes.length) fail(tx('Tick at least one material.'));
  const { data, error } = await supabase.from('stock_codes').delete().in('code', codes).select('code');
  if (error) fail(error.code === '23503' ? tx('This record is used by other records and cannot be deleted. Close or deactivate it.') : error.message);
  await audit(supabase, user, 'master_delete', 'stock_codes', { codes });
  revalidatePath('/app/master-data');
  ok(tx('{n} materials deleted.', { n: data?.length ?? 0 }));
}

/** Materials ticked in the list: add them to the chosen group(s). */
export async function assignGroups(f: FormData) {
  const { supabase, user } = await requireActive();
  await need(supabase, 'anaveri.stock_codes.change');
  const codes = f.getAll('sel').map(String), groups = f.getAll('groups').map(String);
  if (!codes.length || !groups.length) fail(tx('Tick at least one material and choose a group.'));
  const rows = codes.flatMap((stock_code) => groups.map((group_code) => ({ stock_code, group_code })));
  const { error } = await supabase.from('stock_code_groups').upsert(rows, { onConflict: 'org_id,stock_code,group_code', ignoreDuplicates: true });
  if (error) fail(error.message);
  await audit(supabase, user, 'master_save', 'stock_code_groups', { codes, groups });
  revalidatePath('/app/master-data');
  ok(tx('{n} materials assigned.', { n: codes.length }));
}

export async function removeFromGroup(f: FormData) {
  const { supabase } = await requireActive();
  await need(supabase, 'anaveri.stock_codes.change');
  const { error } = await supabase.from('stock_code_groups').delete().eq('stock_code', String(f.get('stock_code'))).eq('group_code', String(f.get('group_code')));
  if (error) fail(error.message);
  revalidatePath('/app/master-data');
}

/** Spreadsheet upload: all rows are checked first; with any error nothing is loaded. */
export async function uploadSheet(f: FormData) {
  const { supabase, user } = await requireActive();
  const key = String(f.get('_m'));
  if (!Object.prototype.hasOwnProperty.call(SHEETS, key)) fail(tx('No such table.'));
  const sheet = SHEETS[key];
  await need(supabase, sheet.perm);
  const file = f.get('file') as File | null;
  if (!file || !file.size) fail(tx('Select a file.'));
  const text = await file.text();
  let { records, errors } = readSheet(sheet, parseSheet(text), fileLang(text)), leftOut: string[] = [], known = new Set<string>();
  if (key === 'stok' && !errors.length && records.length && records.length <= 2000) ({ rows: records, errors, leftOut, known } = await askTheSite(supabase, records));
  if (errors.length) fail(`${tx('Errors in {n} rows, nothing was loaded.', { n: errors.length })} ${errors.slice(0, 8).join(' | ')}${errors.length > 8 ? ' …' : ''}`);
  if (!records.length) fail(tx('No rows to upload were found.'));
  if (records.length > 2000) fail(tx('At most 2000 rows can be uploaded at once.'));
  let n = 0;
  const stop = (message: string) => fail(`${tx('{n} rows were loaded, then it stopped.', { n })} ${message}`);
  if (key === 'ambar') {
    const ids = new Map<string, string>();
    for (const { location, ...w } of records) {
      let id = ids.get(w.code);
      if (!id) {
        const { data: old } = await supabase.from('warehouses').select('id').eq('code', w.code).maybeSingle();
        const res = old ? await supabase.from('warehouses').update(w).eq('id', old.id).select('id') : await supabase.from('warehouses').insert(w).select('id');
        if (res.error || !res.data?.length) stop(res.error?.message ?? tx('You do not have permission for this action.'));
        id = res.data![0].id as string;
        ids.set(w.code, id);
      }
      if (location) {
        const { error } = await supabase.from('locations').upsert({ warehouse_id: id, code: location }, { onConflict: 'warehouse_id,code', ignoreDuplicates: true });
        if (error) stop(error.message);
      }
      n++;
    }
  } else {
    const onConflict = key === 'ambar-kisi' ? 'org_id,alias' : 'code';
    for (const r of records) {
      const { code, ...rest } = r;
      const { error } = key !== 'stok' ? await supabase.from(sheet.table).upsert(r, { onConflict })
        : known.has(code) ? await supabase.from('stock_codes').update(rest).eq('code', code)
        : await supabase.from('stock_codes').insert(r);
      if (error) stop(error.message);
      n++;
    }
  }
  await audit(supabase, user, 'master_import', sheet.table, { rows: n });
  if (key === 'stok') await fillSiteInfo(supabase, records.filter((r) => r.status === 'approved').map((r) => r.code), Date.now() + 10_000);
  revalidatePath('/app/master-data');
  ok(`${tx('{n} rows loaded.', { n })}${leftOut.length ? ` ${tx('Not understood and left out: {words}', { words: leftOut.join(' | ') })}` : ''}`);
}

/** Codes that are not in the list yet are confirmed or made by malzemekodu.com before anything is written. */
async function askTheSite(supabase: Awaited<ReturnType<typeof requireActive>>['supabase'], records: Record<string, any>[]) {
  const codes = [...new Set(records.map((r) => r.code).filter(Boolean))] as string[], known = new Set<string>();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: company }, { data: units }] = await Promise.all([supabase.from('organizations').select('name').eq('id', org).maybeSingle(), supabase.from('units').select('code').limit(2000)]);
  const have = async (list: string[]) => {
    for (let i = 0; i < list.length; i += 200) {
      const { data, error } = await supabase.from('stock_codes').select('code').in('code', list.slice(i, i + 200));
      if (error) fail(error);
      for (const r of data ?? []) known.add(r.code);
    }
  };
  await have(codes);
  const result = await codesFromSite(records, known, new Set((units ?? []).map((u) => u.code as string)), company?.name || 'ImeceOS');
  // A code the site gave may be in the list already: its own name, unit and status stay as they are.
  await have(result.rows.filter((r, i) => r.code && !records[i].code).map((r) => r.code));
  result.rows = result.rows.map((r, i) => {
    if (!r.code || records[i].code || !known.has(r.code)) return r;
    const { status: _s, attributes: _a, description: _d, unit: _u, ...rest } = r;
    return records[i].unit ? { ...rest, unit: records[i].unit } : rest;
  });
  return { ...result, known };
}

/** File of a document template (stored like every attachment, in the organisation's folder). */
export async function uploadTemplateFile(f: FormData) {
  const { supabase, user } = await requireActive();
  await need(supabase, 'anaveri.doc_templates.change');
  const file = f.get('file') as File | null;
  if (!file || !file.size) fail(tx('Select a file.'));
  const doc_id = String(f.get('doc_id'));
  const { data: t } = await supabase.from('doc_templates').select('id').eq('id', doc_id).maybeSingle();
  if (!t) fail(tx('No such table.'));
  const path = await orgPath(supabase, `doc_template/${doc_id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
  const up = await supabase.storage.from('attachments').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (up.error) fail(up.error.message);
  const { error } = await supabase.from('attachments').insert({ doc_type: 'doc_template', doc_id, category: 'template', file_name: file.name, storage_path: path, size_bytes: file.size, uploaded_by: user.id });
  if (error) fail(error.message);
  await audit(supabase, user, 'attach', `doc_template:${doc_id}`, { file: file.name });
  revalidatePath('/app/master-data');
}
