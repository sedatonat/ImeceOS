'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { loadEff } from '@/lib/perms';
import { fail } from '@/lib/fail';
import { str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { tx } from '@/lib/tx';

const BASE = '/app/teams';
async function gate(act: 'create' | 'edit' | 'delete') {
  const c = await requireActive();
  const eff = await loadEff(c.supabase, c.user.id, c.profile.role);
  if (!eff.can('ekipler', act)) fail(tx('You do not have permission for this action.'));
  return c;
}

export async function saveTeam(f: FormData) {
  const c = await gate(str(f, '_code') ? 'edit' : 'create');
  const scope = str(f, 'scope') === 'central' ? 'central' : 'project';
  const row = {
    name: str(f, 'name'), scope, project_id: scope === 'project' ? str(f, 'project_id') : null, department: str(f, 'department'), description: str(f, 'description'),
    route_mode: ['all', 'lead_first', 'round_robin'].includes(str(f, 'route_mode') ?? '') ? str(f, 'route_mode') : 'lead_first',
    auto_department: str(f, 'auto_department'), auto_title: str(f, 'auto_title'),
  };
  if (!row.name) fail(tx('Team name is required.'));
  if (scope === 'project' && !row.project_id) fail(tx('Select a project for a project team.'));
  const old = str(f, '_code');
  let code = old;
  if (old) {
    const { error } = await c.supabase.from('teams').update(row).eq('code', old);
    if (error) fail(error.message);
  } else {
    code = (str(f, 'code') ?? '').toUpperCase().replace(/[^A-Z0-9-]+/g, '-');
    if (!code) fail(tx('Team code is required (e.g. QC-10001).'));
    const { error } = await c.supabase.from('teams').insert({ code, ...row });
    if (error) fail(error.code === '23505' ? tx('This code already exists.') : error.message);
  }
  await audit(c.supabase, c.user, old ? 'team_edit' : 'team_create', code!);
  revalidatePath(BASE);
  redirect(`${BASE}?t=${encodeURIComponent(code!)}`);
}

export async function deleteTeam(f: FormData) {
  const c = await gate('delete');
  const code = str(f, 'code')!;
  const { count } = await c.supabase.from('ncr_assignees').select('ncr_id', { count: 'exact', head: true }).eq('kind', 'team').eq('ref', code);
  if (count) fail(tx('{n} NCRs are assigned to this team; deactivate it first.', { n: count }));
  const { error } = await c.supabase.from('teams').delete().eq('code', code);
  if (error) fail(error.message);
  revalidatePath(BASE);
  redirect(BASE);
}

export async function addMember(f: FormData) {
  const c = await gate('edit');
  const team_code = str(f, 'team_code')!, user_id = str(f, 'user_id');
  if (!user_id) fail(tx('Select a person.'));
  const role = ['lead', 'member', 'deputy'].includes(str(f, 'role') ?? '') ? str(f, 'role')! : 'member';
  const { error } = await c.supabase.from('team_members').upsert({ team_code, user_id, role, source: 'manual', deputy_until: role === 'deputy' ? str(f, 'deputy_until') : null }, { onConflict: 'team_code,user_id' });
  if (error) fail(error.message);
  revalidatePath(BASE);
}
export async function setMemberRole(f: FormData) {
  const c = await gate('edit');
  const role = str(f, 'role')!;
  const { error } = await c.supabase.from('team_members').update({ role, deputy_until: role === 'deputy' ? str(f, 'deputy_until') : null }).eq('team_code', str(f, 'team_code')!).eq('user_id', str(f, 'user_id')!);
  if (error) fail(error.message);
  revalidatePath(BASE);
}
export async function removeMember(f: FormData) {
  const c = await gate('edit');
  const { error } = await c.supabase.from('team_members').delete().eq('team_code', str(f, 'team_code')!).eq('user_id', str(f, 'user_id')!);
  if (error) fail(error.message);
  revalidatePath(BASE);
}

/** Automatic membership: adds active users matching the rule, removes rule-based members who no longer match. Manually added ones are untouched. */
export async function syncRule(f: FormData) {
  const c = await gate('edit');
  const code = str(f, 'team_code')!;
  const { data: t } = await c.supabase.from('teams').select('auto_department, auto_title').eq('code', code).single();
  if (!t?.auto_department) fail(tx('First enter a department in the automatic membership rule.'));
  let q = c.supabase.from('profiles').select('id').eq('status', 'active').ilike('department', t!.auto_department!);
  if (t!.auto_title) q = q.ilike('title', `%${t!.auto_title}%`);
  const { data: match } = await q;
  const want = new Set((match ?? []).map((p) => p.id));
  const { data: cur } = await c.supabase.from('team_members').select('user_id, source').eq('team_code', code);
  const have = new Set((cur ?? []).map((m) => m.user_id));
  const add = Array.from(want).filter((u) => !have.has(u)).map((user_id) => ({ team_code: code, user_id, role: 'member', source: 'rule' }));
  const drop = (cur ?? []).filter((m) => m.source === 'rule' && !want.has(m.user_id)).map((m) => m.user_id);
  if (add.length) await c.supabase.from('team_members').insert(add);
  if (drop.length) await c.supabase.from('team_members').delete().eq('team_code', code).in('user_id', drop);
  await audit(c.supabase, c.user, 'team_sync', code, { added: add.length, removed: drop.length });
  revalidatePath(BASE);
  redirect(`${BASE}?t=${encodeURIComponent(code)}&ok=${encodeURIComponent(tx('Rule applied: {a} added, {d} removed', { a: add.length, d: drop.length }))}`);
}
