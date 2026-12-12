'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str, num, bool } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { leaveAsked, leaveDecided } from './notices';

const why = (m: string) => (/row-level security/.test(m) ? 'Bunun için yetkiniz yok.' : /duplicate/.test(m) ? 'Bu sicil numarası, hesap ya da tarih zaten kayıtlı.' : /check constraint/.test(m) ? 'Tarihleri kontrol edin.' : m);
function done(r: { error: { message: string } | null; data?: unknown[] | null }, path = '/app/ik') {
  if (r.error) fail(why(r.error.message));
  if (Array.isArray(r.data) && !r.data.length) fail('Bunun için yetkiniz yok.');
  revalidatePath(path);
}

export async function saveEmployee(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const row: Record<string, unknown> = { reg_no: str(f, 'reg_no'), first_name: str(f, 'first_name'), last_name: str(f, 'last_name'), title: str(f, 'title'), email: str(f, 'email'), phone: str(f, 'phone'), unit_id: str(f, 'unit_id'), start_date: str(f, 'start_date'), end_date: str(f, 'end_date'), note: str(f, 'note'), annual_leave_days: num(f, 'annual_leave_days') ?? 14 };
  if (f.has('user_id')) row.user_id = str(f, 'user_id');
  if (!row.reg_no || !row.first_name || !row.last_name || !row.start_date) fail('Sicil no, ad, soyad ve işe giriş tarihi gerekli.');
  done(id ? await supabase.from('hr_employees').update(row).eq('id', id).select('id') : await supabase.from('hr_employees').insert(row));
  ok('Personel kartı kaydedildi.');
}

/** Kişisel bilgiler (doğum tarihi, adres, yakını) ayrı tabloda; yazma ve okuma veritabanı işleviyle. */
export async function savePrivate(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('hr_save_private', { p_employee: str(f, 'employee_id'), p_birth: str(f, 'birth_date'), p_address: str(f, 'address') ?? '', p_emergency: str(f, 'emergency_contact') ?? '' });
  if (error) fail(why(error.message));
  revalidatePath('/app/ik');
  ok('Kişisel bilgiler kaydedildi.');
}

/** Gün sayısını veritabanı hesaplar (hafta sonu ve resmî tatil düşülür); formdan gün alınmaz. */
export async function askLeave(f: FormData) {
  const { supabase, user } = await requireActive();
  const start_date = str(f, 'start_date'), end_date = str(f, 'end_date'), employee_id = str(f, 'employee_id');
  if (!employee_id) fail('Size bağlı bir personel kartı yok.');
  if (!start_date || !end_date) fail('Başlangıç ve bitiş tarihi gerekli.');
  // days: veritabanı tetikleyicisi üzerine yazar; sütun boş geçilemediği için yer tutucu.
  const { data, error } = await supabase.from('hr_leaves').insert({ employee_id, kind: str(f, 'kind') ?? 'annual', start_date, end_date, days: 1, note: str(f, 'note') })
    .select('id, kind, start_date, end_date, days').single();
  if (error) fail(why(error.message));
  const { data: e } = await supabase.from('hr_employees').select('first_name, last_name, user_id').eq('id', employee_id).maybeSingle();
  await leaveAsked(supabase, user.id, data, e ? `${e.first_name} ${e.last_name}` : '', e?.user_id);
  revalidatePath('/app/ik');
  ok(`İzin talebi gönderildi: ${String(data.days).replace('.', ',')} iş günü.`);
}

/** Kişi kendi bekleyen iznini iptal eder (kural ve işlev veritabanında: Blok 1, hr_cancel_leave). */
export async function cancelLeave(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('hr_cancel_leave', { p_id: str(f, 'id') });
  if (error) fail(why(error.message));
  revalidatePath('/app/ik');
  ok('İzin talebi iptal edildi.');
}

/** Onay ve ret; "Bugün" ekranından da çağrılır (alan adı status ya da decision). */
export async function decideLeaveCore(f: FormData) {
  const { supabase, user } = await requireActive();
  const status = str(f, 'status') ?? str(f, 'decision');
  if (status !== 'approved' && status !== 'rejected') fail('Geçersiz karar.');
  const r = await supabase.from('hr_leaves').update({ status, decided_by: user.id, decided_at: new Date().toISOString() })
    .eq('id', str(f, 'id')!).eq('status', 'pending').select('id, status, start_date, end_date, employee_id');
  if (r.error) fail(why(r.error.message));
  if (!r.data?.length) fail('Bunun için yetkiniz yok (kendi izninize karar veremezsiniz).');
  const l = r.data[0];
  const { data: e } = await supabase.from('hr_employees').select('user_id').eq('id', l.employee_id).maybeSingle();
  await leaveDecided(supabase, user.id, l, e?.user_id);
  revalidatePath('/app', 'layout');
  return status === 'approved' ? 'İzin onaylandı.' : 'İzin reddedildi.';
}
export async function decideLeave(f: FormData) {
  ok(await decideLeaveCore(f));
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

/** Çıkışı tamamla: zimmetler iade edilmiş olmalı; hesap bu kuruluşta askıya alınır (veritabanı işlevi). */
export async function completeExit(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.rpc('hr_complete_exit', { p_employee: str(f, 'employee_id') });
  if (error) fail(why(error.message));
  revalidatePath('/app/ik');
  ok(data === 'suspended' ? 'Çıkış tamamlandı; kullanıcı hesabı bu kuruluşta askıya alındı.' : 'Çıkış tamamlandı (bağlı kullanıcı hesabı yok).');
}

// ───────── Resmî tatil takvimi ve çalışma haftası ─────────
export async function saveHoliday(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), day = str(f, 'day'), name = str(f, 'name');
  if (!day || !name) fail('Tarih ve ad gerekli.');
  const row = { day, name, half_day: bool(f, 'half_day'), needs_check: bool(f, 'needs_check') };
  done(id ? await supabase.from('hr_holidays').update(row).eq('id', id).select('id') : await supabase.from('hr_holidays').insert(row), '/app/ik/tatiller');
  ok('Tatil kaydedildi.', '/app/ik/tatiller');
}
export async function removeHoliday(f: FormData) {
  const { supabase } = await requireActive();
  done(await supabase.from('hr_holidays').delete().eq('id', str(f, 'id')!).select('id'), '/app/ik/tatiller');
  ok('Tatil silindi.', '/app/ik/tatiller');
}
export async function saveWorkWeek(f: FormData) {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const { error } = await supabase.from('hr_settings').upsert({ org_id: org, saturday_workday: bool(f, 'saturday_workday'), updated_at: new Date().toISOString() });
  if (error) fail(why(error.message));
  revalidatePath('/app/ik/tatiller');
  ok('Çalışma haftası kaydedildi.', '/app/ik/tatiller');
}
