'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, humanError, ok } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { str } from '@/lib/form';
import { cleanChoice } from '@/lib/report-builder';
import { tx } from '@/lib/tx';

const PATH = '/app/reports/builder';

/** Keeps the choices under a name. With an id the user's own report is changed, without one a new report is made. */
export async function saveReport(input: { id: string; name: string; shared: boolean; choice: unknown }): Promise<{ id?: string; error?: string }> {
  const { supabase, user } = await requireActive();
  const name = String(input.name ?? '').trim().slice(0, 120);
  if (!name) return { error: tx('Give the report a name.') };
  const { src, ...config } = cleanChoice((input.choice ?? {}) as Record<string, unknown>);
  const row = { name, source: src, config, shared: input.shared === true };
  const { data, error } = input.id ? await supabase.from('saved_reports').update(row).eq('id', input.id).select('id') : await supabase.from('saved_reports').insert(row).select('id');
  if (error) return { error: humanError(error) };
  if (!data?.length) return { error: tx('The record was not saved: you may not have permission.') };
  await audit(supabase, user, 'saved_report_save', data[0].id, { name, shared: row.shared });
  revalidatePath(PATH);
  return { id: data[0].id };
}

export async function removeReport(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data, error } = await supabase.from('saved_reports').delete().eq('id', id).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('The record was not saved: you may not have permission.'));
  await audit(supabase, user, 'saved_report_delete', id);
  revalidatePath(PATH);
  ok(tx('Deleted'), PATH);
}
