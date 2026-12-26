'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { requireOrg } from '@/lib/org';
import { str, bool } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { notNumber, parseMoney } from '@/lib/number';
import { tx } from '@/lib/tx';

// Permission is enforced in the database (0035). Here we only make the error readable.
const why = (m: string) =>
  /no approved account/.test(m) ? tx('There is no approved account with this e-mail. The person must sign up and be approved first.')
  : /at least one admin/.test(m) ? tx('The organisation must keep at least one administrator.')
  : /only be given access to a project/.test(m) ? tx('A guest can only be given permission within a project scope.')
  : /inside itself/.test(m) ? tx('A unit cannot be moved under itself.')
  : /duplicate key/.test(m) ? tx('This record already exists.')
  : /foreign key/.test(m) ? tx('Other records depend on this one; move them first.')
  : /row-level security|permission denied|not allowed/.test(m) ? tx('You do not have permission for this.')
  : m;

/** A rule may silently ignore an update or delete; say so if no row was returned. */
function done(r: { error: { message: string } | null; data?: unknown[] | null }) {
  if (r.error) fail(why(r.error.message));
  if (Array.isArray(r.data) && !r.data.length) fail(tx('You do not have permission for this.'));
  revalidatePath('/company', 'layout');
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
  if (!name) fail(tx('Name cannot be empty.'));
  done(await supabase.from('organizations').update({ name }).eq('id', orgId).select('id'));
}
export async function createOrg(f: FormData) {
  const { supabase } = await requireOrg();
  const name = str(f, 'name'), email = str(f, 'email');
  if (!name || !email) fail(tx('Organisation name and administrator e-mail are required.'));
  done(await supabase.rpc('create_organization_for', { p_name: name, p_email: email }));
}

export async function addUnit(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const name = str(f, 'name');
  if (!name) fail(tx('Unit name cannot be empty.'));
  done(await supabase.from('org_units').insert({ org_id: orgId, name, kind: str(f, 'kind'), parent_id: str(f, 'parent_id') }));
}
export async function saveUnit(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('org_units').update({ name: str(f, 'name'), kind: str(f, 'kind'), parent_id: str(f, 'parent_id'), sees_group: f.get('sees_group') === 'on' }).eq('org_id', orgId).eq('id', str(f, 'id')!).select('id'));
}
export async function removeUnit(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('org_units').delete().eq('org_id', orgId).eq('id', str(f, 'id')!).select('id'));
}

export async function saveModules(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const { data: mods } = await supabase.from('modules').select('code').eq('is_core', false);
  const on = new Set(f.getAll('on').map(String));
  if (!on.size) fail(tx('Leave at least one module on.'));
  done(await supabase.from('org_modules').upsert((mods ?? []).map((m) => ({ org_id: orgId, module: m.code, enabled: on.has(m.code) })), { onConflict: 'org_id,module' }));
}

/** Who approves: one person, the common steps, or own steps for one kind of document (0174). */
export async function setApprovals(f: FormData) {
  const { supabase } = await requireOrg();
  const plan = f.get('common') ? 'roles' : str(f, 'plan'), from = f.getAll('from').map(String);
  const steps = f.getAll('role').map((role, i) => ({ role: String(role), from: parseMoney(from[i]) ?? 0 }));
  if (steps.some((x) => Number.isNaN(x.from))) fail(notNumber(from.find((x) => Number.isNaN(parseMoney(x)))));
  const { data: n, error } = await supabase.rpc('approval_set', { p_plan: plan, p_type: str(f, 'kind'), p_steps: plan === 'own' ? steps : null });
  if (error) fail(error);
  revalidatePath('/company', 'layout');
  ok(n ? tx('Saved. {n} waiting records follow the new steps.', { n }) : tx('Saved.'));
}

/** Gives a role of the approval steps to a colleague, or takes it back. */
export async function giveRole(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const user_id = str(f, 'user'), role_name = str(f, 'role');
  if (!user_id || !role_name) fail(tx('Choose a person.'));
  if (f.get('off')) return done(await supabase.from('user_roles').delete().eq('org_id', orgId).eq('user_id', user_id!).eq('role_name', role_name!).select('user_id'));
  const { data: m } = await supabase.from('org_members').select('id').eq('org_id', orgId).eq('user_id', user_id!).eq('status', 'active').maybeSingle();
  if (!m) fail(tx('This person is no active member of the company.'));
  done(await supabase.from('user_roles').insert({ org_id: orgId, user_id, role_name }));
}

/** Puts the list "First steps" away for good. */
export async function closeFirstSteps() {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const { error } = await supabase.from('organizations').update({ first_steps: false }).eq('id', org).select('id');
  if (error) fail(error);
  revalidatePath('/app');
}

export async function addMember(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const email = str(f, 'email');
  if (!email) fail(tx('E-mail is required.'));
  done(await supabase.rpc('add_member_by_email', { p_org: orgId, p_email: email, p_kind: str(f, 'kind') ?? 'member', p_unit: str(f, 'unit_id') }));
}
export async function saveMember(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('org_members').update({ status: str(f, 'status'), kind: str(f, 'kind'), unit_id: str(f, 'unit_id') }).eq('org_id', orgId).eq('id', str(f, 'id')!).select('id'));
}

/** Scope field: "" = whole organisation, "u:<id>" = unit and below, "p:<id>" = project. */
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
  if (!reason) fail(tx('Write a reason.'));
  done(await supabase.from('member_overrides').insert({ org_id: orgId, member_id: str(f, 'member_id'), permission: str(f, 'permission'), effect: str(f, 'effect'), reason, expires_on: str(f, 'expires_on'), ...scope(str(f, 'scope')) }));
}
export async function removeOverride(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('member_overrides').delete().eq('org_id', orgId).eq('id', str(f, 'id')!).select('id'));
}

export async function addProfile(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  const name = str(f, 'name');
  if (!name) fail(tx('Profile name is required.'));
  const code = name.toLocaleLowerCase('tr-TR').replace(/\s+/g, '_');
  done(await supabase.from('access_profiles').insert({ org_id: orgId, name, code }));
}
export async function removeProfile(f: FormData) {
  const { supabase, orgId } = await requireOrg();
  done(await supabase.from('access_profiles').delete().eq('org_id', orgId).eq('id', str(f, 'id')!).select('id'));
  redirect('/company/profiles');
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
