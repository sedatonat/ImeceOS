'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str, num } from '@/lib/form';
import { fail } from '@/lib/fail';

const why = (m: string) => (/row-level security/.test(m) ? 'Bunun için yetkiniz yok.' : /duplicate/.test(m) ? 'Bu sicil numarası ya da hesap zaten kayıtlı.' : /check constraint/.test(m) ? 'Tarihleri ve gün sayısını kontrol edin.' : m);
function done(r: { error: { message: string } | null; data?: unknown[] | null }) {
  if (r.error) fail(why(r.error.message));
  if (Array.isArray(r.data) && !r.data.length) fail('Bunun için yetkiniz yok.');
  revalidatePath('/app/ik');
}

export async function saveEmployee(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row = { reg_no: str(f, 'reg_no'), first_name: str(f, 'first_name'), last_name: str(f, 'last_name'), title: str(f, 'title'), email: str(f, 'email'), phone: str(f, 'phone'), unit_id: str(f, 'unit_id'), start_date: str(f, 'start_date'), end_date: str(f, 'end_date'), note: str(f, 'note'), annual_leave_days: num(f, 'annual_leave_days') ?? 14 };
  if (!row.reg_no || !row.first_name || !row.last_name || !row.start_date) fail('Sicil no, ad, soyad ve işe giriş tarihi gerekli.');
  done(id ? await supabase.from('hr_employees').update(row).eq('id', id).select('id') : await supabase.from('hr_employees').insert(row));
}
export async function askLeave(f: FormData) {
  const { supabase } = await requireActive();
  const start_date = str(f, 'start_date'), end_date = str(f, 'end_date'), days = num(f, 'days');
  if (!start_date || !end_date || !days) fail('Başlangıç, bitiş ve gün sayısı gerekli.');
  done(await supabase.from('hr_leaves').insert({ employee_id: str(f, 'employee_id'), kind: str(f, 'kind'), start_date, end_date, days, note: str(f, 'note') }));
}
export async function decideLeave(f: FormData) {
  const { supabase, user } = await requireActive();
  done(await supabase.from('hr_leaves').update({ status: str(f, 'status'), decided_by: user.id, decided_at: new Date().toISOString() }).eq('id', str(f, 'id')!).eq('status', 'pending').select('id'));
}
export async function addCertificate(f: FormData) {
  const { supabase } = await requireActive();
  const name = str(f, 'name');
  if (!name) fail('Belge adı gerekli.');
  done(await supabase.from('hr_certificates').insert({ employee_id: str(f, 'employee_id'), name, issued_on: str(f, 'issued_on'), expires_on: str(f, 'expires_on') }));
}
export async function removeCertificate(f: FormData) {
  const { supabase } = await requireActive();
  done(await supabase.from('hr_certificates').delete().eq('id', str(f, 'id')!).select('id'));
}
