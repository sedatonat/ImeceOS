import { PageHead } from '@/components/Shell';
import { requireAdmin, displayName } from '@/lib/session';
import { toggleRole } from './actions';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';
import { fmtDay } from '@/lib/format';

export default async function Roller() {
  const { supabase } = await requireAdmin();
  const [{ data: people }, { data: ur }, { data: dl }, { data: ar }] = await Promise.all([
    supabase.from('profiles').select('id, first_name, last_name, email, title').eq('status', 'active').order('first_name'),
    supabase.from('user_roles').select('*'), supabase.from('delegations').select('*').gte('end_date', todayIst()), supabase.from('access_roles').select('code, name').order('name'),
  ]);
  const ROLES: [string, string][] = (ar ?? []).map((r) => [r.code, r.name]);
  return (
    <div>
      <PageHead title={tx('Role assignments')} kicker={tx('Roles in the approval matrix · if a role has no one, administrators approve the step · delegations are in user settings')} />
      <div className="card m-4 sm:m-6 overflow-x-auto p-2">
        <table className="tbl">
          <thead><tr><th>{tx('User')}</th>{ROLES.map(([k, l]) => <th key={k} className="!px-1 text-center text-[10px]">{l}</th>)}</tr></thead>
          <tbody>{(people ?? []).map((p) => (
            <tr key={p.id}><td className="whitespace-nowrap">{displayName(p)}<span className="block text-[11px] text-muted">{p.title}</span></td>
              {ROLES.map(([k]) => { const on = (ur ?? []).some((x) => x.user_id === p.id && x.role_name === k); return (
                <td key={k} className="text-center"><form action={toggleRole}><input type="hidden" name="user_id" value={p.id} /><input type="hidden" name="role_name" value={k} /><input type="hidden" name="on" value={on ? '0' : '1'} /><button className={`h-5 w-5 rounded border ${on ? 'border-gold bg-gold text-on-gold' : 'border-border'}`}>{on ? '✓' : ''}</button></form></td>); })}
            </tr>))}</tbody>
        </table>
      </div>
      <section className="card mx-6 mb-6 p-4"><p className="kicker">{tx('Active delegations')}</p>
        <ul className="mt-2 text-sm">{(dl ?? []).map((d) => { const a = people?.find((x) => x.id === d.from_user), b = people?.find((x) => x.id === d.to_user); return <li key={d.id}>{a ? displayName(a) : '?'} → {b ? displayName(b) : '?'} · {d.role_name ?? tx('all roles')} · {fmtDay(d.start_date)} – {fmtDay(d.end_date)} {d.reason && `· ${d.reason}`}</li>; })}</ul>
        {!dl?.length && <p className="mt-2 text-sm text-muted">{tx('None.')}</p>}</section>
    </div>
  );
}
