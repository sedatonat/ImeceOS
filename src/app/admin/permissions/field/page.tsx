import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { requireAdmin } from '@/lib/session';
import { fieldsOf, modByKey, ACCS } from '@/lib/perms';
import { saveFieldAcrossRoles } from '../actions';
import { tx, sys } from '@/lib/tx';

/** Screen 7 · Field detail: access of all roles to a single field on one screen. */
export default async function FieldDetail(props: { searchParams: Promise<{ m?: string; f?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireAdmin();
  const m = modByKey(searchParams.m ?? '');
  if (!m || !searchParams.f) notFound();
  const [{ data: cols }, { data: roles }, { data: mp }, { data: fp }, { data: ur }] = await Promise.all([
    supabase.rpc('perm_columns'), supabase.from('access_roles').select('*').order('name'), supabase.from('role_module_perms').select('*').eq('module', m.key),
    supabase.from('role_field_perms').select('*').eq('module', m.key).eq('field', searchParams.f), supabase.from('user_roles').select('role_name'),
  ]);
  const f = fieldsOf(m, (cols as any[]) ?? []).find((x) => x.key === searchParams.f);
  if (!f) notFound();
  return (
    <div>
      <PageHead title={f.label} kicker={tx('Field · {label} · {key} · {type}{a}', { label: m.label, key: f.key, type: f.type, a: f.sensitive ? ` · ${tx('sensitive')}` : '' })}>
        <Link href={`/admin/permissions/fields?m=${encodeURIComponent(m.key)}`} className="btn-ghost">{tx('← {label} fields', { label: m.label })}</Link>
      </PageHead>
      <form action={saveFieldAcrossRoles} className="card m-4 sm:m-6 overflow-x-auto p-3">
        <input type="hidden" name="module" value={m.key} /><input type="hidden" name="field" value={f.key} />
        <table className="tbl">
          <thead><tr><th>{tx('Role')}</th><th className="text-end">{tx('No. of users')}</th><th>{tx('Module permission')}</th><th>{tx('This field')}</th></tr></thead>
          <tbody>{(roles ?? []).map((r) => {
            const row: any = (mp ?? []).find((x) => x.role_code === r.code);
            const base = !row ? tx('Cannot see module') : row.can_edit || row.can_create ? tx('Writes') : tx('Reads');
            const cur = (fp ?? []).find((x) => x.role_code === r.code)?.access ?? '';
            return (
              <tr key={r.code} className={!row ? 'text-muted' : ''}>
                <td><Link href={`/admin/permissions/${r.code}/fields?m=${encodeURIComponent(m.key)}`} className="text-gold">{sys(r.name)}</Link></td>
                <td className="text-end">{(ur ?? []).filter((x) => x.role_name === r.code).length}</td>
                <td className="text-[12px]">{base}</td>
                <td><select name={`r:${r.code}`} defaultValue={cur} className="input !w-64 py-1 text-[12px]"><option value="">{tx('From module ({base})', { base })}</option>{ACCS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              </tr>);
          })}</tbody>
        </table>
        <div className="mt-3 flex items-center gap-3"><button className="btn-gold">{tx('Save')}</button><span className="text-[12px] text-muted">{tx('Roles without restrictions have full access; the rule only applies to roles that have module permissions defined.')}</span></div>
      </form>
    </div>
  );
}
