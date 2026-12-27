import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import FieldPerms from '@/components/FieldPerms';
import { requireAdmin } from '@/lib/session';
import { PMODS, PGROUPS, fieldsOf, modByKey } from '@/lib/perms';
import { saveFieldPerms } from '../../actions';
import { tx } from '@/lib/tx';

/** Screen 5 · Field permissions of a role: pick a module → set fields from the list to hidden / read / write. */
export default async function RoleFields(props: { params: Promise<{ role: string }>; searchParams: Promise<{ m?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase } = await requireAdmin();
  const [{ data: role }, { data: mp }, { data: fp }, { data: cols }] = await Promise.all([
    supabase.from('access_roles').select('*').eq('code', params.role).maybeSingle(), supabase.from('role_module_perms').select('*').eq('role_code', params.role),
    supabase.from('role_field_perms').select('*').eq('role_code', params.role), supabase.rpc('perm_columns'),
  ]);
  if (!role) notFound();
  const open = (mp ?? []).map((x) => x.module);
  const mkey = searchParams.m ?? open[0] ?? PMODS[1].key;
  const m = modByKey(mkey) ?? PMODS[1];
  const row: any = (mp ?? []).find((x) => x.module === m.key);
  const base = !(mp ?? []).length ? 'write' : !row ? 'hidden' : row.can_edit || row.can_create ? 'write' : 'read';
  const fields = fieldsOf(m, (cols as any[]) ?? []);
  const init = Object.fromEntries((fp ?? []).filter((x) => x.module === m.key).map((x) => [x.field, x.access]));
  const cnt = (k: string) => (fp ?? []).filter((x) => x.module === k).length;
  return (
    <div>
      <PageHead title={tx('{name} · field permissions', { name: role.name })} kicker={tx('Role · {code} · {length} field rules', { code: role.code, length: (fp ?? []).length })}>
        <Link href={`/admin/permissions/${role.code}`} className="btn-ghost">{tx('← Module permissions')}</Link>
      </PageHead>
      <div className="flex flex-col gap-4 p-6 xl:flex-row">
        <nav className="space-y-3 xl:w-64">
          {PGROUPS.map((g) => (
            <div key={g}><p className="kicker">{g}</p>
              {PMODS.filter((x) => x.group === g && x.tables.length).map((x) => (
                <Link key={x.key} href={`?m=${encodeURIComponent(x.key)}`} className={`mt-1 flex justify-between rounded-lg px-3 py-1.5 text-[13px] ${x.key === m.key ? 'bg-gold text-on-gold' : open.length && !open.includes(x.key) ? 'text-muted/60 hover:bg-surface' : 'hover:bg-surface'}`}>
                  <span>{x.label}</span>{cnt(x.key) > 0 && <span className="text-[11px]">{cnt(x.key)}</span>}</Link>))}
            </div>))}
        </nav>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-baseline gap-3"><p className="text-lg font-semibold">{m.label}</p><span className="text-[12px] text-muted">{tx('{length} fields · tables: {a}', { length: fields.length, a: m.tables.join(', ') })}</span>
            {base === 'hidden' && <span className="text-[12px] text-danger">{tx('The role cannot see this module; field rules have no effect.')}</span>}</div>
          <FieldPerms key={m.key} fields={fields} init={init} base={base} role={role.code} module={m.key} action={saveFieldPerms} />
        </div>
      </div>
    </div>
  );
}
