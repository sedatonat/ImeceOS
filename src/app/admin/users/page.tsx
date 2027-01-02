import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Avatar } from '@/app/app/tasks/ui';
import Status from '@/components/Status';
import { requireAdmin, displayName, type Profile } from '@/lib/session';
import { fmtDateTime, ago } from '@/lib/format';
import { setRole, setStatus } from '../actions';
import { tx, L } from '@/lib/tx';

const GROUPS: { key: string; title: string; test: (p: Profile) => boolean }[] = L([
  { key: 'admin', title: 'Admin', test: (p) => p.status === 'active' && p.role === 'admin' },
  { key: 'manager', title: 'Manager', test: (p) => p.status === 'active' && p.role === 'manager' },
  { key: 'user', title: 'User', test: (p) => p.status === 'active' && p.role === 'user' },
  { key: 'pending', title: 'Awaiting approval', test: (p) => p.status === 'pending' },
  { key: 'closed', title: 'Suspended / rejected', test: (p) => p.status === 'suspended' || p.status === 'rejected' },
]);
const COLS: [string, string][] = L([['name', 'User'], ['created_at', 'Signed up'], ['last_seen_at', 'Last seen']]);

export default async function Users(props: { searchParams: Promise<{ sirala?: string; yon?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireAdmin();
  const key = searchParams.sirala ?? 'last_seen_at';
  const asc = searchParams.yon === 'artan';
  const [{ data }, { data: ur }, { data: roles }, { data: mp }] = await Promise.all([supabase.from('profiles').select('*').eq('kind', 'staff'), supabase.from('user_roles').select('*'), supabase.from('access_roles').select('code, name'), supabase.from('role_module_perms').select('role_code')]);
  const rolesOf = (id: string) => (ur ?? []).filter((x) => x.user_id === id).map((x) => x.role_name);
  const rn = (c: string) => roles?.find((r) => r.code === c)?.name ?? c;
  const restricted = (id: string) => rolesOf(id).some((r) => (mp ?? []).some((m) => m.role_code === r));
  const rows = ((data ?? []) as Profile[]).sort((a, b) => {
    const va = key === 'name' ? displayName(a).toLocaleLowerCase('tr') : (a as any)[key] ?? '';
    const vb = key === 'name' ? displayName(b).toLocaleLowerCase('tr') : (b as any)[key] ?? '';
    return (va < vb ? -1 : va > vb ? 1 : 0) * (asc ? 1 : -1);
  });
  return (
    <div>
      <PageHead title={tx('Users')} kicker={tx('Admin · {length} accounts', { length: rows.length })} />
      <div className="space-y-4 p-4 sm:p-6">
        {GROUPS.map((g) => {
          const members = rows.filter(g.test);
          if (!members.length) return null;
          return (
            <section key={g.key} className="card overflow-hidden">
              <p className="flex items-center gap-2 border-b border-border px-4 py-3 text-[14px] font-semibold">{g.title}<span className="rounded-full bg-surface-2 px-2 text-[12px] font-normal text-muted">{members.length}</span></p>
              <div className="overflow-x-auto"><table className="tbl min-w-full">
                <thead><tr>
                  <th>{tx('User')}</th><th>{tx('Account role')}</th><th>{tx('Access roles')}</th><th>{tx('Permissions')}</th>
                  {COLS.slice(1).map(([k, l]) => (
                    <th key={k}><Link href={`?sirala=${k}&yon=${key === k && !asc ? 'artan' : 'azalan'}`} className={key === k ? 'text-gold' : ''}>{l}{key === k ? (asc ? ' ↑' : ' ↓') : ''}</Link></th>
                  ))}
                  <th>{tx('Before')}</th><th>{tx('Company')}</th><th>{tx('Status')}</th><th>{tx('Action')}</th>
                </tr></thead>
                <tbody>{members.map((p) => (
                  <tr key={p.id}>
                    <td><Link href={`/admin/users/${p.id}`} className="flex items-center gap-2.5 hover:text-gold"><Avatar name={displayName(p)} size={30} /><span className="min-w-0"><span className="block font-medium">{displayName(p)}</span><span className="block text-[11px] text-muted">{p.email}</span></span></Link></td>
                    <td>{p.id === user.id || p.status !== 'active' ? <span className="text-[12px]">{({ admin: 'Admin', manager: tx('Manager'), user: tx('User') } as any)[p.role]}{p.id === user.id && <span className="text-muted">{' '}{tx('· you')}</span>}</span> : (
                      <form action={setRole} className="flex gap-1"><input type="hidden" name="id" value={p.id} />
                        <select name="role" defaultValue={p.role} className="input w-28 py-1 text-[12px]"><option value="user">{tx('User')}</option><option value="manager">{tx('Manager')}</option><option value="admin">Admin</option></select>
                        <button className="text-[12px] text-gold">{tx('Save')}</button></form>)}</td>
                    <td className="max-w-[280px]">{rolesOf(p.id).length ? <div className="flex flex-wrap gap-1">{rolesOf(p.id).map((r) => <Link key={r} href={`/admin/permissions/${r}`} className="rounded-lg border border-border px-2 py-0.5 text-[11px] hover:border-gold">{rn(r)}</Link>)}</div> : <span className="text-[12px] text-muted">—</span>}
                      <Link href={`/admin/users/${p.id}`} className="mt-1 block text-[11px] text-gold">{tx('Change roles →')}</Link></td>
                    <td className="text-[12px]">{p.role === 'admin' ? <span className="text-gold">{tx('Full (admin)')}</span> : restricted(p.id) ? <Link href={`/admin/permissions/effective?u=${p.id}`} className="text-ok">{tx('Restricted')}</Link> : <span className="text-muted">{tx('Unrestricted')}</span>}</td>
                    <td className="text-muted">{fmtDateTime(p.created_at)}</td>
                    <td className="text-muted">{fmtDateTime(p.last_seen_at)}</td>
                    <td className="text-muted">{ago(p.last_seen_at)}</td>
                    <td className="text-muted">{[p.company, p.department].filter(Boolean).join(' · ') || '—'}</td>
                    <td><Status s={p.status} /></td>
                    <td>
                      {p.id === user.id ? <Link href={`/admin/users/${p.id}`} className="text-[12px] text-gold">{tx('Permission card')}</Link> : (
                        <div className="flex flex-wrap items-center gap-2">
                          {p.status === 'active' && <form action={setStatus}><input type="hidden" name="id" value={p.id} /><button name="status" value="suspended" className="text-[12px] text-danger">{tx('Suspend')}</button></form>}
                          {(p.status === 'suspended' || p.status === 'rejected') && <form action={setStatus}><input type="hidden" name="id" value={p.id} /><button name="status" value="active" className="text-[12px] text-ok">{tx('Activate')}</button></form>}
                          {p.status === 'pending' && <Link href="/admin/approvals" className="text-[12px] text-gold">{tx('Go to approval →')}</Link>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}</tbody>
              </table></div>
            </section>
          );
        })}
        <p className="text-[12px] text-muted">{tx('The account role (Admin / Manager / User) sets the sign-in level; access roles set module and field permissions. Accounts are deleted from the Supabase panel. Every action is written to the audit trail.')}</p>
      </div>
    </div>
  );
}
