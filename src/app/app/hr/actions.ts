'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { bool, num, str, within } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { leaveAsked, leaveDecided } from './notices';
import { fmtDay, fmtNum } from '@/lib/format';
import { documentsDue } from '@/lib/hr-documents';
import { tx } from '@/lib/tx';

const why = (m: string) => (/row-level security/.test(m) ? tx('You do not have permission for this.') : /duplicate/.test(m) ? tx('This employee number, account or date is already recorded.') : /check constraint/.test(m) ? tx('Check the dates.') : m);
function done(r: { error: { message: string } | null; data?: unknown[] | null }, path = '/app/hr') {
  if (r.error) fail(why(r.error.message));
  if (Array.isArray(r.data) && !r.data.length) fail(tx('You do not have permission for this.'));
  revalidatePath(path);
}

export async function saveEmployee(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row: Record<string, unknown> = { reg_no: str(f, 'reg_no'), first_name: str(f, 'first_name'), last_name: str(f, 'last_name'), title: str(f, 'title'), email: str(f, 'email'), phone: str(f, 'phone'), unit_id: str(f, 'unit_id'), project_id: str(f, 'project_id'), manager_id: str(f, 'manager_id'), start_date: str(f, 'start_date'), end_date: str(f, 'end_date'), note: str(f, 'note'), annual_leave_days: num(f, 'annual_leave_days') ?? 14, leave_before: within(f, 'leave_before', tx('Leave used before our records'), 0, 2000) ?? 0 };
  if (f.has('user_id')) row.user_id = str(f, 'user_id');
  if (!row.reg_no || !row.first_name || !row.last_name || !row.start_date) fail(tx('Employee no., first name, last name and hire date are required.'));
  done(id ? await supabase.from('hr_employees').update(row).eq('id', id).select('id') : await supabase.from('hr_employees').insert(row));
  ok(tx('Employee card saved.'));
}

/** Personal details (date of birth, address, next of kin) are in a separate table; written and read through a database function. */
export async function savePrivate(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('hr_save_private', { p_employee: str(f, 'employee_id'), p_birth: str(f, 'birth_date'), p_address: str(f, 'address') ?? '', p_emergency: str(f, 'emergency_contact') ?? '' });
  if (error) fail(why(error.message));
  revalidatePath('/app/hr');
  ok(tx('Personal details saved.'));
}

/** The database calculates the number of days (weekends and public holidays excluded); no day count is taken from the form. */
export async function askLeave(f: FormData) {
  const { supabase, user } = await requireActive();
  const start_date = str(f, 'start_date'), end_date = str(f, 'end_date'), employee_id = str(f, 'employee_id');
  if (!employee_id) fail(tx('There is no employee card linked to you.'));
  if (!start_date || !end_date) fail(tx('Start and end date are required.'));
  // days: a database trigger overwrites it; placeholder because the column cannot be empty.
  const { data, error } = await supabase.from('hr_leaves').insert({ employee_id, kind: str(f, 'kind') ?? 'annual', start_date, end_date, days: 1, note: str(f, 'note') })
    .select('id, kind, start_date, end_date, days').single();
  if (error) fail(why(error.message));
  const { data: e } = await supabase.from('hr_employees').select('first_name, last_name, user_id').eq('id', employee_id).maybeSingle();
  await leaveAsked(supabase, user.id, data, e ? `${e.first_name} ${e.last_name}` : '', e?.user_id);
  revalidatePath('/app/hr');
  ok(tx('Leave request sent: {a} working days.', { a: fmtNum(data.days) }));
}

/** A person cancels their own pending leave (rule and function in the database: Block 1, hr_cancel_leave). */
export async function cancelLeave(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('hr_cancel_leave', { p_id: str(f, 'id') });
  if (error) fail(why(error.message));
  revalidatePath('/app/hr');
  ok(tx('Leave request cancelled.'));
}

/** Approve and reject; also called from the "Today" screen (field name status or decision). */
export async function decideLeaveCore(f: FormData) {
  const { supabase, user } = await requireActive();
  const status = str(f, 'status') ?? str(f, 'decision');
  if (status !== 'approved' && status !== 'rejected') fail(tx('Invalid decision.'));
  const r = await supabase.from('hr_leaves').update({ status, decided_by: user.id, decided_at: new Date().toISOString(), decision_note: str(f, 'remarks') })
    .eq('id', str(f, 'id')!).eq('status', 'pending').select('id, status, start_date, end_date, employee_id, decision_note');
  if (r.error) fail(why(r.error.message));
  if (!r.data?.length) fail(tx('You do not have permission for this (you cannot decide on your own leave).'));
  const l = r.data[0];
  const { data: e } = await supabase.from('hr_employees').select('user_id').eq('id', l.employee_id).maybeSingle();
  await leaveDecided(supabase, user.id, l, e?.user_id);
  revalidatePath('/app', 'layout');
  return status === 'approved' ? tx('Leave approved.') : tx('Leave rejected.');
}
export async function decideLeave(f: FormData) {
  ok(await decideLeaveCore(f));
}

export async function addCertificate(f: FormData) {
  const { supabase } = await requireActive();
  const name = str(f, 'name');
  if (!name) fail(tx('Document name is required.'));
  done(await supabase.from('hr_certificates').insert({ employee_id: str(f, 'employee_id'), name, issued_on: str(f, 'issued_on'), expires_on: str(f, 'expires_on') }));
}
/** One training or renewal for many people: each gets a new document with the same name, the old one stays as history. */
export async function renewDocuments(f: FormData) {
  const { supabase } = await requireActive();
  const name = str(f, 'name'), issued_on = str(f, 'issued_on'), expires_on = str(f, 'expires_on'), who = new Set(f.getAll('who').map(String));
  if (!who.size) fail(tx('Tick the people whose document was renewed.'));
  if (!issued_on || !expires_on) fail(tx('Write the day it was renewed and until when it is valid.'));
  if (expires_on! <= issued_on!) fail(tx('Check the dates.'));
  const due = (await documentsDue(supabase)).filter((d) => d.name === name && who.has(d.employee_id)), rows = due.filter((d) => d.expires_on < expires_on!);
  if (!due.length) fail(tx('These documents are already renewed.'));
  if (!rows.length) fail(tx('The new end date must be later than the old one.'));
  done(await supabase.from('hr_certificates').insert(rows.map((d) => ({ employee_id: d.employee_id, name: d.name, issued_on, expires_on }))), '/app/hr/centre');
  ok(rows.length === 1 ? tx('The document is renewed until {d}.', { d: fmtDay(expires_on!) }) : tx('{n} documents are renewed until {d}.', { n: rows.length, d: fmtDay(expires_on!) }));
}
export async function removeCertificate(f: FormData) {
  const { supabase } = await requireActive();
  done(await supabase.from('hr_certificates').delete().eq('id', str(f, 'id')!).select('id'));
}

/** Complete the exit: custody items must be returned; the account is suspended in this organization (database function). */
export async function completeExit(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('hr_complete_exit', { p_employee: str(f, 'employee_id') });
  if (error) fail(why(error.message));
  revalidatePath('/app/hr');
  ok(data === 'suspended' ? tx('Exit completed; the user account is suspended in this organisation.') : tx('Exit completed (no linked user account).'));
}

// ───────── Public holiday calendar and work week ─────────
export async function saveHoliday(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), day = str(f, 'day'), name = str(f, 'name');
  if (!day || !name) fail(tx('Date and name are required.'));
  const row = { day, name, half_day: bool(f, 'half_day'), needs_check: bool(f, 'needs_check') };
  done(id ? await supabase.from('hr_holidays').update(row).eq('id', id).select('id') : await supabase.from('hr_holidays').insert(row), '/app/hr/holidays');
  ok(tx('Holiday saved.'), '/app/hr/holidays');
}
export async function removeHoliday(f: FormData) {
  const { supabase } = await requireActive();
  done(await supabase.from('hr_holidays').delete().eq('id', str(f, 'id')!).select('id'), '/app/hr/holidays');
  ok(tx('Holiday deleted.'), '/app/hr/holidays');
}
export async function saveWorkWeek(f: FormData) {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const { error } = await supabase.from('hr_settings').upsert({ org_id: org, saturday_workday: bool(f, 'saturday_workday'), updated_at: new Date().toISOString() });
  if (error) fail(why(error.message));
  revalidatePath('/app/hr/holidays');
  ok(tx('Work week saved.'), '/app/hr/holidays');
}
