import { SectionBar } from '@/components/ui';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireAdmin, displayName } from '@/lib/session';
import { ACTS, PMODS, PGROUPS, compute, fieldsOf, modByKey, accLabel } from '@/lib/perms';
import { tx } from '@/lib/tx';

/** Screen 9 · Effective permission: what a user can actually see and write, and why (role / field rule / exception). */
export default async function Effective(props: { searchParams: Promise<{ u?: string; m?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireAdmin();
  const { data: people } = await supabase.from('profiles').select('id, first_name, last_name, email, role').eq('status', 'active').order('first_name');
  const u = people?.find((p) => p.id === searchParams.u) ?? people?.[0];
  const [{ data: ur }, { data: mp }, { data: fp }, { data: ov }, { data: cols }] = await Promise.all([
    supabase.from('user_roles').select('role_name').eq('user_id', u?.id ?? ''), supabase.from('role_module_perms').select('*'), supabase.from('role_field_perms').select('*'),
    supabase.from('user_perm_overrides').select('*').eq('user_id', u?.id ?? ''), supabase.rpc('perm_columns'),
  ]);
  const eff = compute({ roles: (ur ?? []).map((x) => x.role_name), mp: mp ?? [], fp: fp ?? [], ov: ov ?? [], admin: u?.role === 'admin' });
  const m = searchParams.m ? modByKey(searchParams.m) : undefined;
  return (
    <div>
      <PageHead title={tx('Effective permissions')} kicker={tx('Permissions · screens and fields the user sees, with the reason')} />
      <div className="space-y-4 p-4 sm:p-6">
        <form className="card flex flex-wrap items-center gap-2 p-3">
          <select name="u" defaultValue={u?.id} className="input !w-72">{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select>
          <select name="m" defaultValue={searchParams.m ?? ''} className="input !w-72"><option value="">{tx('— pick a module for field breakdown —')}</option>{PMODS.filter((x) => x.tables.length).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
          <button className="btn-ghost">{tx('Show')}</button>
          {u && <Link href={`/admin/users/${u.id}`} className="ms-auto text-[12px] text-gold">{tx('User card →')}</Link>}
        </form>
        {u && <p className="text-sm">{displayName(u)} · {eff.admin ? tx('Admin: has access to everything.') : eff.restricted ? tx('Restricted · roles: {a}', { a: eff.roles.join(', ') }) : tx('Unrestricted · {a} → all modules open.', { a: eff.roles.length ? tx('no module permission defined in their roles') : tx('no role assigned') })}</p>}
        {m && (
          <section className="card overflow-hidden"><SectionBar title={<>{tx('{label} · fields', { label: m.label })}</>} /><div className="overflow-x-auto p-3">

            <table className="tbl"><thead><tr><th>{tx('Field name')}</th><th>{tx('Access')}</th><th>{tx('Why')}</th></tr></thead>
              <tbody>{fieldsOf(m, (cols as any[]) ?? []).map((f) => { const a = eff.field(m.key, f.key); return (
                <tr key={f.key}><td>{f.label} <span className="font-mono text-[10px] text-muted">{f.key}</span></td><td className={a === 'hidden' ? 'text-danger' : a === 'read' ? 'text-warn' : 'text-ok'}>{accLabel(a)}</td><td className="text-[12px] text-muted">{eff.why(m.key, f.key)}</td></tr>); })}</tbody></table>
          </div></section>)}
        <section className="card overflow-hidden"><SectionBar title={tx('Module permissions')} sub={tx('The Reason column shows which role or exception it came from')} /><div className="overflow-x-auto p-3">
          <table className="tbl">
            <thead><tr><th>{tx('Module')}</th>{ACTS.map(([k, l]) => <th key={k} className="text-center">{l}</th>)}<th>{tx('Why')}</th><th /></tr></thead>
            {PGROUPS.map((g) => <tbody key={g}><tr><td colSpan={9} className="kicker !pt-3 text-gold">{g}</td></tr>{PMODS.filter((x) => x.group === g).map((x) => { const fl = eff.mod(x.key); return (
              <tr key={x.key} className={fl.view ? '' : 'text-muted'}><td>{x.label}</td>{ACTS.map(([k]) => <td key={k} className={`text-center ${fl[k] ? 'text-ok' : 'text-muted'}`}>{fl[k] ? '✓' : '·'}</td>)}<td className="text-[11px] text-muted">{eff.why(x.key)}</td><td>{x.tables.length > 0 && <Link href={`?u=${u?.id}&m=${encodeURIComponent(x.key)}`} className="text-[12px] text-gold">{tx('fields')}</Link>}</td></tr>); })}</tbody>)}
          </table>
        </div></section>
      </div>
    </div>
  );
}
