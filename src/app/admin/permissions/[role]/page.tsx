import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import PermMatrix from '@/components/PermMatrix';
import { requireAdmin, displayName } from '@/lib/session';
import { ACTS, PMODS } from '@/lib/perms';
import { saveModulePerms, saveRole, deleteRole } from '../actions';
import { tx, sys } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';

/** Screen 4 · Role detail: module × action matrix, role information, users in the role. */
export default async function RoleModules(props: { params: Promise<{ role: string }> }) {
  const params = await props.params;
  const { supabase } = await requireAdmin();
  const [{ data: role }, { data: mp }, { data: ur }, { data: people }, { data: fp }] = await Promise.all([
    supabase.from('access_roles').select('*').eq('code', params.role).maybeSingle(), supabase.from('role_module_perms').select('*').eq('role_code', params.role),
    supabase.from('user_roles').select('user_id').eq('role_name', params.role), supabase.from('profiles').select('id, first_name, last_name, email, title').eq('status', 'active').order('first_name'),
    supabase.from('role_field_perms').select('module').eq('role_code', params.role),
  ]);
  if (!role) notFound();
  const init: Record<string, string[]> = {};
  for (const r of mp ?? []) init[r.module] = ACTS.filter(([a]) => (r as any)[`can_${a}`]).map(([a]) => a);
  const members = (ur ?? []).map((x) => x.user_id);
  const fieldMods = Array.from(new Set((fp ?? []).map((x) => x.module)));
  return (
    <div>
      <PageHead title={sys(role.name)} kicker={tx('Role · {code} · {length} users · {length2} modules', { code: role.code, length: members.length, length2: (mp ?? []).length })}>
        <Link href={`/admin/permissions/${role.code}/fields`} className="btn-ghost">{tx('Field permissions ({length})', { length: (fp ?? []).length })}</Link>
        <Link href={`/admin/permissions/compare?a=${role.code}`} className="btn-ghost">{tx('Compare')}</Link>
      </PageHead>
      <div className="grid grid-cols-1 gap-4 p-4 sm:p-6 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <PermMatrix mods={PMODS.map(({ key, label, group }) => ({ key, label: label + (fieldMods.includes(key) ? tx(' ·  has field rules') : ''), group }))} acts={ACTS} init={init} role={role.code} action={saveModulePerms} />
        <aside className="space-y-4">
          <form action={saveRole} className="card space-y-2 p-4">
            <p className="font-semibold">{tx('Role information')}</p>
            <input type="hidden" name="_old" value={role.code} />
            <input name="name" defaultValue={role.name} className="input" required />
            <input name="code" defaultValue={role.code} className="input" required readOnly={role.is_system} />
            <textarea name="description" defaultValue={role.description ?? ''} rows={2} className="input" placeholder={tx('Description')} />
            <button className="btn-gold w-full">{tx('Save')}</button>
          </form>
          <section className="card p-4">
            <p className="font-semibold">{tx('Users in this role')}</p>
            <ul className="mt-2 space-y-1 text-sm">{(people ?? []).filter((p) => members.includes(p.id)).map((p) => <li key={p.id}><Link href={`/admin/users/${p.id}`} className="text-gold">{displayName(p)}</Link> <span className="text-[11px] text-muted">{p.title}</span></li>)}</ul>
            {!members.length && <p className="mt-2 text-sm text-muted">{tx('No one yet. Add from the user card or the “Role assignments” tab.')}</p>}
          </section>
          {!role.is_system && <form action={deleteRole} className="text-end"><input type="hidden" name="code" value={role.code} /><DeleteButton what={sys(role.name)} className="text-[12px] text-danger" message={members.length ? tx('{n} people lose this role with it. This cannot be undone.', { n: members.length }) : undefined}>{tx('Delete role')}</DeleteButton></form>}
          <p className="px-1 text-[12px] text-muted">{tx('Clicking an action header toggles the column, “all” toggles the row. Choosing create/edit/delete turns on “view” for that module automatically.')}</p>
        </aside>
      </div>
    </div>
  );
}
