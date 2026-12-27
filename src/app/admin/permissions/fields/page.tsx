import { SectionBar } from '@/components/ui';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireAdmin } from '@/lib/session';
import { PMODS, PGROUPS, fieldsOf, accLabel } from '@/lib/perms';
import { tx } from '@/lib/tx';

/** Screen 6 · Field catalogue: data entry fields of all modules, sensitive flags and in which roles they are restricted. */
export default async function FieldCatalog(props: { searchParams: Promise<{ q?: string; g?: string; m?: string; h?: string; k?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireAdmin();
  const [{ data: cols }, { data: fp }, { data: roles }] = await Promise.all([supabase.rpc('perm_columns'), supabase.from('role_field_perms').select('*'), supabase.from('access_roles').select('code, name')]);
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr');
  const all = PMODS.filter((m) => m.tables.length).flatMap((m) => fieldsOf(m, (cols as any[]) ?? []).map((f) => ({ ...f, m })));
  const rows = all.filter((x) => (!searchParams.g || x.m.group === searchParams.g) && (!searchParams.m || x.m.key === searchParams.m) && (!searchParams.h || x.sensitive) && (!q || (x.label + ' ' + x.key + ' ' + x.m.label).toLocaleLowerCase('tr').includes(q)))
    .map((x) => ({ ...x, rules: (fp ?? []).filter((r) => r.module === x.m.key && r.field === x.key) }))
    .filter((x) => !searchParams.k || x.rules.length);
  const rn = (c: string) => roles?.find((r) => r.code === c)?.name ?? c;
  return (
    <div>
      <PageHead title={tx('Field catalogue')} kicker={tx('Permissions · {length} fields · {length2} modules · {length3} rules', { length: all.length, length2: PMODS.filter((m) => m.tables.length).length, length3: (fp ?? []).length })} />
      <div className="space-y-3 p-4 sm:p-6">
        <form className="card flex flex-wrap gap-2 p-3">
          <input name="q" defaultValue={searchParams.q} placeholder={tx('Search field (e.g. price, amount, plate)…')} className="input !w-72" />
          <select name="g" defaultValue={searchParams.g ?? ''} className="input !w-40"><option value="">{tx('All groups')}</option>{PGROUPS.map((g) => <option key={g}>{g}</option>)}</select>
          <select name="m" defaultValue={searchParams.m ?? ''} className="input !w-64"><option value="">{tx('All modules')}</option>{PMODS.filter((m) => m.tables.length).map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>
          <label className="flex items-center gap-1 text-[12px] text-muted"><input type="checkbox" name="h" value="1" defaultChecked={!!searchParams.h} />{' '}{tx('sensitive only')}</label>
          <label className="flex items-center gap-1 text-[12px] text-muted"><input type="checkbox" name="k" value="1" defaultChecked={!!searchParams.k} />{' '}{tx('with rules only')}</label>
          <button className="btn-ghost">{tx('Filter')}</button>
        </form>
        <section className="card overflow-hidden"><SectionBar title={tx('Fields')} sub={tx('Click a field: access of all roles to it')} /><div className="overflow-x-auto p-3">
          <table className="tbl">
            <thead><tr><th>{tx('Module')}</th><th>{tx('Field name')}</th><th>{tx('Technical name')}</th><th>{tx('Item type')}</th><th>{tx('Sensitive')}</th><th>{tx('Role rules')}</th><th /></tr></thead>
            <tbody>{rows.slice(0, 500).map((x) => (
              <tr key={x.m.key + x.key}>
                <td className="text-[12px] text-muted">{x.m.group} · {x.m.label}</td>
                <td>{x.label}</td><td className="font-mono text-[11px] text-muted">{x.key}</td><td className="text-[11px] text-muted">{({ text: tx('Text'), number: tx('Number'), date: tx('Date'), select: tx('List'), area: tx('Long text') } as Record<string, string>)[x.type] ?? x.type}</td>
                <td>{x.sensitive ? <span className="text-[11px] text-warn">{tx('sensitive')}</span> : ''}</td>
                <td className="text-[12px]">{x.rules.map((r) => <span key={r.role_code} className={`me-2 ${r.access === 'hidden' ? 'text-danger' : r.access === 'read' ? 'text-warn' : 'text-ok'}`}>{rn(r.role_code)}: {accLabel(r.access)}</span>)}</td>
                <td><Link href={`/admin/permissions/field?m=${encodeURIComponent(x.m.key)}&f=${encodeURIComponent(x.key)}`} className="text-[12px] text-gold">{tx('Edit')}</Link></td>
              </tr>))}</tbody>
          </table>
          {rows.length > 500 && <p className="p-2 text-[12px] text-muted">{tx('Showing first 500 / {length}; narrow with search or module.', { length: rows.length })}</p>}
          {!rows.length && <p className="p-3 text-sm text-muted">{tx('No matching fields.')}</p>}
        </div></section>
      </div>
    </div>
  );
}
