import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import Status from '@/components/Status';
import { requireAdmin, displayName, type Profile } from '@/lib/session';
import { fmtDateTime, fmtDay } from '@/lib/format';
import { ACTS, PMODS, PGROUPS, compute, ACCS, accLabel, modByKey } from '@/lib/perms';
import { setRole } from '../../actions';
import { setUserRoles, addOverride, removeOverride } from '../../permissions/actions';
import { tx, sys } from '@/lib/tx';

/** Screen 2 · User permission card: account role, access roles, effective module summary, personal exceptions. */
export default async function UserCard(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase, user } = await requireAdmin();
  const [{ data: p }, { data: roles }, { data: ur }, { data: mp }, { data: fp }, { data: ov }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', params.id).maybeSingle<Profile>(), supabase.from('access_roles').select('*').order('name'),
    supabase.from('user_roles').select('role_name').eq('user_id', params.id), supabase.from('role_module_perms').select('*'), supabase.from('role_field_perms').select('*'),
    supabase.from('user_perm_overrides').select('*').eq('user_id', params.id).order('module').order('field'),
  ]);
  if (!p) notFound();
  const mine = (ur ?? []).map((x) => x.role_name);
  const eff = compute({ roles: mine, mp: mp ?? [], fp: fp ?? [], ov: ov ?? [], admin: p.role === 'admin' });
  const open = PMODS.filter((m) => eff.mod(m.key).view);
  const fieldRules = (fp ?? []).filter((x) => mine.includes(x.role_code));
  return (
    <div>
      <PageHead title={displayName(p)} back={{ href: '/admin/users', label: tx('Users') }} kicker={tx('User · {email} · {a}', { email: p.email, a: [p.company, p.department, p.title].filter(Boolean).join(' · ') || '—' })}>
        <Link href={`/admin/permissions/effective?u=${p.id}`} className="btn-ghost">{tx('Effective permission breakdown')}</Link>
      </PageHead>
      <div className="grid grid-cols-1 gap-4 p-4 sm:p-6 xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-4">
          <section className="card space-y-2 p-4 text-sm">
            <div className="flex items-center justify-between"><p className="font-semibold">{tx('Account details')}</p><Status s={p.status} /></div>
            <p className="text-muted">{tx('Signed up {a} · last seen {b}', { a: fmtDateTime(p.created_at), b: fmtDateTime(p.last_seen_at) })}</p>
            {p.id === user.id ? <p>{tx('Account role:')}{' '}<b>Admin</b> <span className="text-muted">{tx('(you cannot change your own role)')}</span></p> : (
              <form action={setRole} className="flex items-center gap-2"><input type="hidden" name="id" value={p.id} /><span className="text-muted">{tx('Account role')}</span>
                <select name="role" defaultValue={p.role} className="input !w-36 py-1"><option value="user">{tx('User')}</option><option value="manager">{tx('Manager')}</option><option value="admin">Admin</option></select><button className="text-[12px] text-gold">{tx('Save')}</button></form>)}
            <p className="text-[12px] text-muted">{tx('Admin sees every module; a manager\'s and user\'s access comes from the roles below.')}</p>
          </section>
          <form action={setUserRoles} className="card p-4">
            <input type="hidden" name="user_id" value={p.id} />
            <div className="flex items-center justify-between"><p className="font-semibold">{tx('Access roles')}</p><button className="btn-gold !py-1 text-[12px]">{tx('Save')}</button></div>
            <div className="mt-2 grid grid-cols-1 gap-1">
              {(roles ?? []).map((r) => { const n = (mp ?? []).filter((x) => x.role_code === r.code).length; return (
                <label key={r.code} className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-surface">
                  <input type="checkbox" name="role" value={r.code} defaultChecked={mine.includes(r.code)} />
                  <span className="flex-1">{sys(r.name)}</span><span className="text-[11px] text-muted">{n ? tx('{n} modules', { n }) : tx('undefined')}</span>
                  <Link href={`/admin/permissions/${r.code}`} className="text-[11px] text-gold">›</Link>
                </label>); })}
            </div>
            <p className="mt-2 text-[12px] text-muted">{tx('The same roles are also used in the approval matrix (the approval step goes to this role).')}</p>
          </form>
        </div>
        <div className="space-y-4">
          <section className="card p-4">
            <p className="font-semibold">{tx('Effective access · {a}', { a: eff.admin ? tx('admin (full)') : eff.restricted ? tx('restricted · {length}/{length2} modules', { length: open.length, length2: PMODS.length }) : tx('unrestricted (no module permission in their roles)') })}</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {PGROUPS.map((g) => (
                <div key={g}><p className="kicker text-gold">{g}</p>
                  <ul className="mt-1 space-y-0.5 text-[12px]">{PMODS.filter((m) => m.group === g).map((m) => { const fl = eff.mod(m.key); return (
                    <li key={m.key} className={`flex justify-between gap-2 ${fl.view ? '' : 'text-muted line-through'}`}><span>{m.label}</span>
                      <span className="whitespace-nowrap text-[11px]">{fl.view ? ACTS.filter(([a]) => fl[a]).map(([, l]) => l[0]).join('') : '—'}</span></li>); })}</ul>
                </div>))}
            </div>
            <p className="mt-3 text-[11px] text-muted">{tx('Letters: G view · O create · D edit · S delete · O approve · D export. For details and reasons see “Effective permission breakdown”.')}</p>
          </section>
          <section className="card overflow-x-auto p-4">
            <p className="font-semibold">{tx('Field rules from their roles ({length})', { length: fieldRules.length })}</p>
            <table className="tbl mt-2"><thead><tr><th>{tx('Role')}</th><th>{tx('Module')}</th><th>{tx('Field name')}</th><th>{tx('Access')}</th></tr></thead>
              <tbody>{fieldRules.map((x) => <tr key={x.role_code + x.module + x.field}><td>{x.role_code}</td><td>{modByKey(x.module)?.label ?? x.module}</td><td className="font-mono text-[11px]">{x.field}</td><td>{accLabel(x.access)}</td></tr>)}</tbody></table>
            {!fieldRules.length && <p className="text-sm text-muted">{tx('None.')}</p>}
          </section>
          <section className="card p-4">
            <p className="font-semibold">{tx('Personal exceptions')}</p>
            <ul className="mt-2 space-y-1 text-sm">{(ov ?? []).map((o) => (
              <li key={o.module + o.field} className="flex items-center gap-2"><span className="flex-1">{modByKey(o.module)?.label ?? o.module}{o.field && <span className="font-mono text-[11px]"> · {o.field}</span>} → {accLabel(o.access)}{o.expires_on && <span className="text-muted">{' '}{tx('· until {expires_on}', { expires_on: fmtDay(o.expires_on) })}</span>}{o.note && <span className="text-muted"> · {o.note}</span>}</span>
                <form action={removeOverride}><input type="hidden" name="user_id" value={p.id} /><input type="hidden" name="module" value={o.module} /><input type="hidden" name="field" value={o.field} /><button className="text-[12px] text-danger">{tx('Remove')}</button></form></li>))}</ul>
            <form action={addOverride} className="mt-3 grid gap-2 sm:grid-cols-6">
              <input type="hidden" name="user_id" value={p.id} />
              <select name="module" className="input sm:col-span-2" required><option value="">{tx('Module…')}</option>{PMODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>
              <input name="field" placeholder={tx('Field (blank = module)')} className="input" />
              <select name="access" className="input">{ACCS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <DateField name="expires_on" className="input" />
              <button className="btn-gold">{tx('Add')}</button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
