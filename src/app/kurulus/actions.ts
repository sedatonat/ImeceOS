'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { requireOrg } from '@/lib/org';
import { str, bool } from '@/lib/form';
import { fail } from '@/lib/fail';

// Yetki veritabanında uygulanır (0035). Burada yalnız hatayı anlaşılır hale getiriyoruz.
const why = (m: string) =>
  /no approved account/.test(m) ? 'Bu e-postayla onaylanmış bir hesap yok. Kişi önce kayıt olmalı ve onaylanmalı.'
  : /at least one admin/.test(m) ? 'Kuruluşta en az bir yönetici kalmalı.'
  : /only be given access to a project/.test(m) ? 'Misafire yalnız proje kapsamında yetki verilebilir.'
  : /inside itself/.test(m) ? 'Bir birim kendi altına taşınamaz.'
  : /duplicate key/.test(m) ? 'Bu kayıt zaten var.'
  : /foreign key/.test(m) ? 'Bu kayda bağlı başka kayıtlar var; önce onları taşıyın.'
  : /row-level security|permission denied|not allowed/.test(m) ? 'Bunun için yetkiniz yok.'
  : m;

/** Kural bir güncellemeyi ya da silmeyi sessizce yok sayabilir; hiç satır dönmediyse bunu söyle. */
function done(r: { error: { message: string } | null; data?: unknown[] | null }) {
  if (r.error) fail(why(r.error.message));
  if (Array.isArray(r.data) && !r.data.length) fail('Bunun için yetkiniz yok.');
  revalidatePath('/kurulus', 'layout');
}

export async function switchOrg(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('set_active_org', { p_org: str(f, 'org') });
  if (error) fail(why(error.message));
  revalidatePath('/', 'layout');
  redirect(str(f, 'to') ?? '/app');
}

export async function renameOrg(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const name = str(f, 'name');
  if (!name) fail('Ad boş olamaz.');
  done(await supabase.from('organizations').update({ name }).eq('id', orgId).select('id'));
}
export async function createOrg(f: FormData) {
  const { supabase } = await requireOrg();
  const name = str(f, 'name'), email = str(f, 'email');
  if (!name || !email) fail('Kuruluş adı ve yönetici e-postası gerekli.');
  done(await supabase.rpc('create_organization_for', { p_name: name, p_email: email }));
}

export async function addUnit(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const name = str(f, 'name');
  if (!name) fail('Birim adı boş olamaz.');
  done(await supabase.from('org_units').insert({ org_id: orgId, name, kind: str(f, 'kind'), parent_id: str(f, 'parent_id') }));
}
export async function saveUnit(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('org_units').update({ name: str(f, 'name'), kind: str(f, 'kind'), parent_id: str(f, 'parent_id') }).eq('org_id', orgId).eq('id', str(f, 'id')!).select('id'));
}
export async function removeUnit(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('org_units').delete().eq('org_id', orgId).eq('id', str(f, 'id')!).select('id'));
}

export async function saveModules(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const { data: mods } = await supabase.from('modules').select('code').eq('is_core', false);
  const on = new Set(f.getAll('on').map(String));
  const rows = (mods ?? []).map((m) => ({ org_id: orgId, module: m.code, enabled: on.has(m.code), level: bool(f, `detail:${m.code}`) ? 'detailed' : 'simple' }));
  done(await supabase.from('org_modules').upsert(rows, { onConflict: 'org_id,module' }));
}

export async function addMember(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const email = str(f, 'email');
  if (!email) fail('E-posta gerekli.');
  done(await supabase.rpc('add_member_by_email', { p_org: orgId, p_email: email, p_kind: str(f, 'kind') ?? 'member', p_unit: str(f, 'unit_id') }));
}
export async function saveMember(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('org_members').update({ status: str(f, 'status'), kind: str(f, 'kind'), unit_id: str(f, 'unit_id') }).eq('org_id', orgId).eq('id', str(f, 'id')!).select('id'));
}

/** Kapsam alanı: "" = tüm kuruluş, "u:<id>" = birim ve altı, "p:<id>" = proje. */
const scope = (v: string | null) => ({ unit_id: v?.startsWith('u:') ? v.slice(2) : null, project_id: v?.startsWith('p:') ? v.slice(2) : null });

export async function giveProfile(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('member_profiles').insert({ org_id: orgId, member_id: str(f, 'member_id'), profile_id: str(f, 'profile_id'), ...scope(str(f, 'scope')) }));
}
export async function takeProfile(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('member_profiles').delete().eq('org_id', orgId).eq('id', str(f, 'id')!).select('id'));
}
export async function addOverride(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const reason = str(f, 'reason');
  if (!reason) fail('Gerekçe yazın.');
  done(await supabase.from('member_overrides').insert({ org_id: orgId, member_id: str(f, 'member_id'), permission: str(f, 'permission'), effect: str(f, 'effect'), reason, expires_on: str(f, 'expires_on'), ...scope(str(f, 'scope')) }));
}
export async function removeOverride(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('member_overrides').delete().eq('org_id', orgId).eq('id', str(f, 'id')!).select('id'));
}

export async function addProfile(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const name = str(f, 'name');
  if (!name) fail('Profil adı gerekli.');
  const code = name.toLocaleLowerCase('tr-TR').replace(/\s+/g, '_');
  done(await supabase.from('access_profiles').insert({ org_id: orgId, name, code }));
}
export async function removeProfile(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('access_profiles').delete().eq('org_id', orgId).eq('id', str(f, 'id')!).select('id'));
  redirect('/kurulus/profiller');
}
export async function saveProfile(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const id = str(f, 'id')!;
  const want = f.getAll('perm').map(String);
  const { data: have, error } = await supabase.from('profile_permissions').select('permission').eq('org_id', orgId).eq('profile_id', id);
  if (error) fail(why(error.message));
  const had = (have ?? []).map((x) => x.permission);
  const add = want.filter((k) => !had.includes(k)), drop = had.filter((k) => !want.includes(k));
  if (add.length) done(await supabase.from('profile_permissions').insert(add.map((permission) => ({ org_id: orgId, profile_id: id, permission }))));
  if (drop.length) done(await supabase.from('profile_permissions').delete().eq('profile_id', id).in('permission', drop).select('permission'));
}
