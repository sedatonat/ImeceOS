import { SectionBar } from '@/components/ui';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireAdmin, displayName } from '@/lib/session';
import { PMODS } from '@/lib/perms';
import { saveRole } from './actions';
import { tx, sys } from '@/lib/tx';

/** Screen 3 · Roles: access roles, user / module / field rule counts, new role and copying. */
export default async function Roles() {
  const { supabase } = await requireAdmin();
  const [{ data: roles }, { data: ur }, { data: mp }, { data: fp }, { data: people }] = await Promise.all([
    supabase.from('access_roles').select('*').order('name'), supabase.from('user_roles').select('*'), supabase.from('role_module_perms').select('role_code, module, can_edit, can_create'),
    supabase.from('role_field_perms').select('role_code, access'), supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
  ]);
  const name = (id: string) => { const p = people?.find((x) => x.id === id); return p ? displayName(p) : '?'; };
  return (
    <div>
      <PageHead title={tx('Roles and permissions')} kicker={tx('Admin · {a} roles · {length} modules', { a: roles?.length ?? 0, length: PMODS.length })} />
      <div className="grid grid-cols-1 gap-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="card overflow-hidden"><SectionBar title={tx('Roles')} n={roles?.length ?? 0} sub={tx('Click a role name: module and field permissions')} /><div className="overflow-x-auto p-3">
          <table className="tbl">
            <thead><tr><th>{tx('Role')}</th><th>{tx('Users')}</th><th className="text-end">{tx('Modules visible')}</th><th className="text-end">{tx('Writable')}</th><th className="text-end">{tx('Field rule count')}</th><th>{tx('Status')}</th><th /></tr></thead>
            <tbody>{(roles ?? []).map((r) => {
              const users = (ur ?? []).filter((x) => x.role_name === r.code);
              const mods = (mp ?? []).filter((x) => x.role_code === r.code);
              const fr = (fp ?? []).filter((x) => x.role_code === r.code);
              return (
                <tr key={r.code}>
                  <td><Link href={`/admin/permissions/${r.code}`} className="text-gold">{sys(r.name)}</Link><span className="block text-[11px] text-muted">{r.code}{r.is_system && tx(' · approval matrix role')}</span></td>
                  <td className="text-[12px]">{users.length ? users.slice(0, 3).map((u) => name(u.user_id)).join(', ') + (users.length > 3 ? ` +${users.length - 3}` : '') : <span className="text-muted">—</span>}</td>
                  <td className="text-end">{mods.length}</td>
                  <td className="text-end">{mods.filter((m) => m.can_edit || m.can_create).length}</td>
                  <td className="text-end">{fr.length ? <span>{tx('{length} hidden · {length2} read', { length: fr.filter((x) => x.access === 'hidden').length, length2: fr.filter((x) => x.access === 'read').length })}</span> : '—'}</td>
                  <td>{mods.length ? <span className="text-[12px] text-ok">{tx('Restricted profile')}</span> : <span className="text-[12px] text-muted">{tx('Undefined (full access)')}</span>}</td>
                  <td className="whitespace-nowrap text-[12px]"><Link href={`/admin/permissions/${r.code}`} className="text-gold">{tx('Modules')}</Link> · <Link href={`/admin/permissions/${r.code}/fields`} className="text-gold">{tx('Fields')}</Link></td>
                </tr>);
            })}</tbody>
          </table>
        </div></section>
        <aside className="space-y-4">
          <form action={saveRole} className="card space-y-2 p-4">
            <p className="-mx-4 -mt-4 mb-3 border-b border-border px-4 py-3 text-[14px] font-semibold">{tx('New role')}</p>
            <input name="name" placeholder={tx('Name (e.g. Site foreman)')} className="input" required />
            <input name="code" placeholder={tx('Code (e.g. site_chief)')} className="input" required />
            <textarea name="description" placeholder={tx('Description')} rows={2} className="input" />
            <label className="block text-[12px] text-muted">{tx('Copy permissions')}
              <select name="copy_from" className="input mt-1"><option value="">{tx('— start empty —')}</option>{(roles ?? []).map((r) => <option key={r.code} value={r.code}>{sys(r.name)}</option>)}</select></label>
            <button className="btn-gold w-full">{tx('Create new')}</button>
          </form>
          <div className="card space-y-2 p-4 text-[12px] text-muted">
            <p className="font-semibold text-ink">{tx('How does it work?')}</p>
            <p>{tx('A role becomes a “restricted profile” once it gets at least one module permission. If one of a user\'s roles is restricted, they only see the modules open in their roles; with several roles the permissions are combined (the widest applies).')}</p>
            <p>{tx('A field rule only narrows the module permission: a role that can edit a module can make a field “view only” or “hidden”.')}</p>
            <p>{tx('A user exception overrides the role. An Admin account sees everything.')}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
