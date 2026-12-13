'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/session';
import { fail } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { ACTS, PMODS } from '@/lib/perms';
import { tx } from '@/lib/tx';

const s = (f: FormData, k: string) => { const v = f.get(k)?.toString().trim(); return v ? v : null; };
const done = (...paths: string[]) => { paths.forEach((p) => revalidatePath(p)); revalidatePath('/admin/permissions', 'layout'); };

export async function saveRole(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const code = s(f, 'code')?.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const name = s(f, 'name');
  if (!code || !name) fail(tx('Code and name are required.'));
  const old = s(f, '_old');
  const row = { code, name, description: s(f, 'description') };
  const { error } = old ? await supabase.from('access_roles').update(row).eq('code', old) : await supabase.from('access_roles').insert(row);
  if (error) fail(error.code === '23505' ? tx('This code already exists.') : error.message);
  if (old && old !== code) await supabase.from('user_roles').update({ role_name: code }).eq('role_name', old);
  const from = s(f, 'copy_from');
  if (!old && from) {
    const [{ data: mp }, { data: fp }] = await Promise.all([supabase.from('role_module_perms').select('*').eq('role_code', from), supabase.from('role_field_perms').select('*').eq('role_code', from)]);
    if (mp?.length) await supabase.from('role_module_perms').insert(mp.map((x) => ({ ...x, role_code: code })));
    if (fp?.length) await supabase.from('role_field_perms').insert(fp.map((x) => ({ ...x, role_code: code })));
  }
  await audit(supabase, user, old ? 'perm_role_edit' : 'perm_role_add', code, { from });
  done('/admin/permissions');
  redirect(`/admin/permissions/${code}`);
}

export async function deleteRole(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const code = s(f, 'code')!;
  const { data: r } = await supabase.from('access_roles').select('is_system').eq('code', code).single();
  if (r?.is_system) fail(tx('A system role (used in the approval matrix) cannot be deleted; you can clear its permissions.'));
  await supabase.from('user_roles').delete().eq('role_name', code);
  const { error } = await supabase.from('access_roles').delete().eq('code', code);
  if (error) fail(error.message);
  await audit(supabase, user, 'perm_role_delete', code);
  done('/admin/permissions');
  redirect('/admin/permissions');
}

/** Module matrix: rewrites all module rows of the role from the p:<module>:<action> boxes in the form. */
export async function saveModulePerms(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const role = s(f, 'role')!;
  const rows = PMODS.map((m) => {
    const r: any = { role_code: role, module: m.key };
    for (const [a] of ACTS) r[`can_${a}`] = f.get(`p:${m.key}:${a}`) === '1';
    if (!r.can_view && ACTS.some(([a]) => r[`can_${a}`])) r.can_view = true; // who can write can view
    return r;
  }).filter((r) => ACTS.some(([a]) => r[`can_${a}`]));
  await supabase.from('role_module_perms').delete().eq('role_code', role);
  if (rows.length) { const { error } = await supabase.from('role_module_perms').insert(rows); if (error) fail(error.message); }
  await audit(supabase, user, 'perm_modules', role, { modules: rows.length });
  done(`/admin/permissions/${role}`);
}

/** Field permissions: f:<field> = '' (from module) | hidden | read | write. Rewritten per role + module. */
export async function saveFieldPerms(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const role = s(f, 'role')!, mod = s(f, 'module')!;
  const rows: any[] = [];
  f.forEach((v, k) => { if (k.startsWith('f:') && v) rows.push({ role_code: role, module: mod, field: k.slice(2), access: v.toString() }); });
  await supabase.from('role_field_perms').delete().eq('role_code', role).eq('module', mod);
  if (rows.length) { const { error } = await supabase.from('role_field_perms').insert(rows); if (error) fail(error.message); }
  await audit(supabase, user, 'perm_fields', role, { module: mod, rules: rows.length });
  done(`/admin/permissions/${role}/fields`);
}

/** Writes the access of all roles for a single field (field detail screen). */
export async function saveFieldAcrossRoles(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const mod = s(f, 'module')!, field = s(f, 'field')!;
  const rows: any[] = [];
  f.forEach((v, k) => { if (k.startsWith('r:') && v) rows.push({ role_code: k.slice(2), module: mod, field, access: v.toString() }); });
  await supabase.from('role_field_perms').delete().eq('module', mod).eq('field', field);
  if (rows.length) { const { error } = await supabase.from('role_field_perms').insert(rows); if (error) fail(error.message); }
  await audit(supabase, user, 'perm_field_roles', `${mod}.${field}`, { rules: rows.length });
  done('/admin/permissions/field');
}

/** Rewrites the user's access roles (user_roles) from the boxes in the form. */
export async function setUserRoles(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const uid = s(f, 'user_id')!;
  const roles = f.getAll('role').map(String);
  await supabase.from('user_roles').delete().eq('user_id', uid);
  if (roles.length) { const { error } = await supabase.from('user_roles').insert(roles.map((r) => ({ user_id: uid, role_name: r }))); if (error) fail(error.message); }
  await audit(supabase, user, 'user_roles_set', uid, { roles });
  revalidatePath('/admin/users'); revalidatePath(`/admin/users/${uid}`); revalidatePath('/admin/roles');
}

export async function addOverride(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const row = { user_id: s(f, 'user_id'), module: s(f, 'module'), field: s(f, 'field') ?? '', access: s(f, 'access'), note: s(f, 'note'), expires_on: s(f, 'expires_on') };
  if (!row.user_id || !row.module || !row.access) fail(tx('User, module and access are required.'));
  const { error } = await supabase.from('user_perm_overrides').upsert(row);
  if (error) fail(error.message);
  await audit(supabase, user, 'perm_override_add', row.user_id!, row);
  revalidatePath('/admin/permissions/exceptions'); revalidatePath(`/admin/users/${row.user_id}`);
}
export async function removeOverride(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const uid = s(f, 'user_id')!;
  await supabase.from('user_perm_overrides').delete().eq('user_id', uid).eq('module', s(f, 'module')!).eq('field', s(f, 'field') ?? '');
  await audit(supabase, user, 'perm_override_remove', uid, { module: s(f, 'module'), field: s(f, 'field') });
  revalidatePath('/admin/permissions/exceptions'); revalidatePath(`/admin/users/${uid}`);
}
