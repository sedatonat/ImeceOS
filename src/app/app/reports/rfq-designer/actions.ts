'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { str, bool } from '@/lib/form';
import { designChoice } from '@/lib/report-defs';
import { tx } from '@/lib/tx';

const PATH = '/app/reports/rfq-designer';

/** Saves the previewed fields, grouping and rules under a label; the same label is overwritten. */
export async function saveTemplate(f: FormData) {
  const { supabase, user } = await requireActive();
  const label = str(f, 'label');
  if (!label) fail(tx('Give the template a label.'));
  const config = designChoice((k) => f.getAll(k).map(String));
  const { data: old } = await supabase.from('rfq_report_templates').select('id, created_by').eq('label', label!).maybeSingle();
  const row: Record<string, unknown> = { label, config, is_default: bool(f, 'is_default') };
  // Only the creator decides whether others may edit.
  if (!old || old.created_by === user.id) row.allow_editing = bool(f, 'allow_editing');
  const { data, error } = old ? await supabase.from('rfq_report_templates').update(row).eq('id', old.id).select('id') : await supabase.from('rfq_report_templates').insert(row).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('The record was not saved: you may not have permission.'));
  await audit(supabase, user, 'rfq_report_template_save', data![0].id, { label });
  revalidatePath(PATH);
  ok(tx('Saved'), `${PATH}?tpl=${data![0].id}`);
}

export async function deleteTemplate(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data, error } = await supabase.from('rfq_report_templates').delete().eq('id', id).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('The record was not saved: you may not have permission.'));
  await audit(supabase, user, 'rfq_report_template_delete', id);
  revalidatePath(PATH);
  ok(tx('Deleted'), PATH);
}
