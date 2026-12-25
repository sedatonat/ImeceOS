'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireActive } from '@/lib/session';
import { bulkRecords, regNumbers } from '@/lib/bulk-server';
import { compare, fileIds, MAX_ROWS, targetOf } from '@/lib/bulk';
import { fileLang } from '@/lib/number';
import { parseSheet } from '@/lib/sheet';
import { readXlsx } from '@/lib/xlsx-read';
import { fail, ok } from '@/lib/fail';
import { tx, type Lang } from '@/lib/tx';

const HERE = '/app/master-data/bulk';

/** Reads the changed file and keeps the differences as a draft. No record is touched here. */
export async function readFile(f: FormData) {
  const { supabase } = await requireActive();
  const key = String(f.get('list')), t = targetOf(key), file = f.get('file') as File | null;
  if (!t) fail(tx('No such table.'));
  if (!file || !file.size) fail(tx('Select a file.'));
  if (file.size > 8_000_000) fail(tx('The file is too large. Choose a smaller file.'));
  let grid: (string | number)[][] = [], lang: Lang | undefined;
  try { if (/\.(csv|txt)$/i.test(file.name)) { const text = await file.text(); grid = parseSheet(text); lang = fileLang(text); } else grid = readXlsx(Buffer.from(await file.arrayBuffer())); } catch { fail(tx('The file could not be read. Save it as an Excel workbook (.xlsx).')); }
  const ids = fileIds(t, grid);
  if (!ids) fail(tx('This file was not downloaded from this list. Download the list first, change it and upload the same file.'));
  const { rows, errors } = compare(t, grid, await bulkRecords(supabase, t, { ids: Array.from(new Set(ids)) }), lang);
  if (t.table === 'hr_employees') {
    // The file shows the registration number of the manager, the card keeps the person.
    const people = await regNumbers(supabase, rows.map((r) => r.after.manager_reg_no as string | null), 'reg_no');
    for (const r of rows) {
      if (!('manager_reg_no' in r.after)) continue;
      const no = r.after.manager_reg_no as string | null, id = no ? people.get(no) : null;
      delete r.after.manager_reg_no;
      if (id === undefined) errors.push(tx('{who}: there is no employee with registration number {no}.', { who: r.label, no }));
      else if (id === r.id) errors.push(tx('{who}: a person cannot be their own manager.', { who: r.label }));
      else r.after.manager_id = id;
    }
  }
  if (errors.length) fail(`${tx('Nothing was changed. Rows to correct: {n}.', { n: errors.length })} ${errors.slice(0, 4).join(' | ')}${errors.length > 4 ? ' …' : ''}`);
  if (!rows.length) fail(tx('The file holds no change.'));
  if (rows.length > MAX_ROWS) fail(tx('At most 2000 records can be changed at once'));
  const { data: id, error } = await supabase.rpc('bulk_draft', { p_target: key, p_file: file.name, p_rows: rows });
  if (error) fail(error.message);
  if (!id) fail(tx('The file holds no change.'));
  redirect(`${HERE}?id=${id}`);
}

/** Runs the steps until nothing is left; a run that was cut off can simply be continued. */
async function finish(supabase: SupabaseClient, id: string, undo: boolean, conflicts: boolean) {
  for (let i = 0; i < 25; i++) {
    const { data, error } = await supabase.rpc('bulk_step', { p_id: id, p_undo: undo, p_with_conflicts: conflicts, p_limit: 100 });
    if (error) fail(error.message);
    if (!data) break;
  }
  revalidatePath('/app', 'layout');
}
export async function applyUpdate(f: FormData) {
  const { supabase } = await requireActive();
  const id = String(f.get('id'));
  await finish(supabase, id, false, f.get('conflicts') === '1');
  const { count } = await supabase.from('bulk_update_rows').select('id', { count: 'exact', head: true }).eq('update_id', id).eq('state', 'done');
  ok(tx('{n} records updated.', { n: count ?? 0 }), `${HERE}?id=${id}`);
}
export async function undoUpdate(f: FormData) {
  const { supabase } = await requireActive();
  const id = String(f.get('id'));
  await finish(supabase, id, true, false);
  const { count } = await supabase.from('bulk_update_rows').select('id', { count: 'exact', head: true }).eq('update_id', id).eq('state', 'undone');
  ok(tx('{n} records are back to their old values.', { n: count ?? 0 }), `${HERE}?id=${id}`);
}
export async function dropDraft(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('bulk_updates').delete().eq('id', String(f.get('id'))).eq('status', 'draft');
  if (error) fail(error.message);
  redirect(HERE);
}
