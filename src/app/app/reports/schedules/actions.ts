'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { str, bool } from '@/lib/form';
import { REPORTS } from '@/lib/reports';
import { REPORT_KEYS } from '@/lib/report-defs';
import { parseCron } from '@/lib/cron-expr';
import { sendSchedule } from '@/lib/report-mail';
import { tx } from '@/lib/tx';

export async function saveSchedule(f: FormData) {
  const { supabase, user } = await requireActive();
  const report_key = str(f, 'report_key') ?? '', period = str(f, 'period') ?? '';
  if (!REPORT_KEYS.includes(report_key) && !REPORTS.some((r) => r.key === report_key)) fail(tx('Choose a report.'));
  if (!parseCron(period)) fail(tx('The period must be a cron expression with five fields, for example 0 7 * * 1.'));
  const recipients = f.getAll('recipient_ids').map(String).filter(Boolean);
  const row = { report_key, period, report_template: str(f, 'report_template'), mail_subject: str(f, 'mail_subject'), mail_content: str(f, 'mail_content'), is_disabled: bool(f, 'is_disabled'), recipient_ids: recipients.length ? recipients : null };
  const id = str(f, 'id');
  const { data, error } = id ? await supabase.from('report_schedules').update(row).eq('id', id).select('id') : await supabase.from('report_schedules').insert(row).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('The record was not saved: you may not have permission.'));
  await audit(supabase, user, 'report_schedule_save', data![0].id, { report_key, period });
  revalidatePath('/app/reports/schedules');
  ok(tx('Saved'), '/app/reports/schedules');
}
export async function deleteSchedule(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('report_schedules').delete().eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, 'report_schedule_delete', id);
  revalidatePath('/app/reports/schedules');
}
export async function sendNow(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data: s } = await supabase.from('report_schedules').select('*').eq('id', str(f, 'id')!).maybeSingle();
  if (!s) fail(tx('Not found'));
  const { data: allowed } = await supabase.rpc('has_perm', { p_org: s!.org_id, p_key: 'rapor.report_schedules.change' });
  if (!allowed) fail(tx('You do not have permission for this action.'));
  const status = await sendSchedule(supabase, s);
  await audit(supabase, user, 'report_schedule_send', s!.id, { status });
  revalidatePath('/app/reports/schedules');
  if (status === 'no_provider') fail(tx('The mail was not sent: no mail provider is set up.'));
  if (status === 'no_recipient') fail(tx('The mail was not sent: no recipient is chosen.'));
  if (status !== 'sent') fail(tx('The mail could not be sent.'));
  ok(tx('Mail sent.'));
}
