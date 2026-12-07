'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin, displayName } from '@/lib/session';
import { audit } from '@/lib/audit';
import { sendMail, mails } from '@/lib/mail';
import { fail } from '@/lib/fail';

const str = (f: FormData, k: string) => (f.get(k)?.toString().trim() || null);

function refresh() {
  revalidatePath('/admin', 'layout');
  revalidatePath('/app', 'layout');
}

export async function approve(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const id = str(f, 'id')!;
  const { data: p, error } = await supabase.from('profiles').update({
    status: 'active', role: str(f, 'role') ?? 'user',
    company: str(f, 'company'), department: str(f, 'department'), title: str(f, 'title'),
    decided_by: user.id, decided_at: new Date().toISOString(), reject_reason: null,
  }).eq('id', id).select('*').single();
  if (error) fail(error.message);
  const m = mails.approved(displayName(p));
  const sent = await sendMail(p.email, m.subject, m.html);
  await audit(supabase, user, 'approve', p.email, { role: p.role, mail: sent });
  refresh();
}

export async function reject(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const id = str(f, 'id')!;
  const reason = str(f, 'reason');
  const { data: p, error } = await supabase.from('profiles').update({
    status: 'rejected', reject_reason: reason, decided_by: user.id, decided_at: new Date().toISOString(),
  }).eq('id', id).select('*').single();
  if (error) fail(error.message);
  const m = mails.rejected(displayName(p), reason);
  const sent = await sendMail(p.email, m.subject, m.html);
  await audit(supabase, user, 'reject', p.email, { reason, mail: sent });
  refresh();
}

export async function setStatus(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const id = str(f, 'id')!;
  const status = str(f, 'status')!;
  if (id === user.id) fail('Kendi hesabınızın durumunu değiştiremezsiniz.');
  const { data: p } = await supabase.from('profiles').update({ status, decided_by: user.id, decided_at: new Date().toISOString() }).eq('id', id).select('email').single();
  await audit(supabase, user, status === 'suspended' ? 'suspend' : 'reactivate', p?.email ?? id);
  refresh();
}

export async function setRole(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const id = str(f, 'id')!;
  const role = str(f, 'role')!;
  if (id === user.id && role !== 'admin') fail('Kendi admin rolünüzü kaldıramazsınız.');
  const { data: p } = await supabase.from('profiles').update({ role }).eq('id', id).select('email').single();
  await audit(supabase, user, 'role', p?.email ?? id, { role });
  refresh();
}

export async function addAdminEmail(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const email = str(f, 'email')?.toLowerCase();
  if (!email?.includes('@')) fail('Geçerli e-posta girin.');
  await supabase.from('admin_emails').insert({ email });
  await audit(supabase, user, 'admin_email_add', email);
  revalidatePath('/admin/ayarlar');
}

export async function removeAdminEmail(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const email = str(f, 'email')!;
  await supabase.from('admin_emails').delete().eq('email', email);
  await audit(supabase, user, 'admin_email_remove', email);
  revalidatePath('/admin/ayarlar');
}

/** Firma kurulumu: açık modüller (org_settings.enabled_apps). */
export async function setOrgApps(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const apps = f.getAll('app').map(String);
  if (!apps.length) fail('En az bir modül açık olmalı.');
  const { error } = await supabase.from('org_settings').upsert({ key: 'enabled_apps', value: apps, updated_at: new Date().toISOString() });
  if (error) fail(error.message);
  await audit(supabase, user, 'org_apps', 'enabled_apps', { apps });
  revalidatePath('/app', 'layout'); revalidatePath('/admin/ayarlar');
}
