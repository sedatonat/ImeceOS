import { SectionBar } from '@/components/ui';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireAdmin } from '@/lib/session';
import { PMODS, PGROUPS, fieldsOf, accLabel } from '@/lib/perms';

/** Ekran 6 · Alan kataloğu: tüm modüllerdeki veri giriş alanları, hassas işaretleri ve hangi rolde kısıtlı oldukları. */
export default async function FieldCatalog({ searchParams }: { searchParams: { q?: string; g?: string; m?: string; h?: string; k?: string } }) {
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
      <PageHead title="Alan kataloğu" kicker={`Yetki · ${all.length} alan · ${PMODS.filter((m) => m.tables.length).length} modül · ${(fp ?? []).length} kural`} />
      <div className="space-y-3 p-4 sm:p-6">
        <form className="card flex flex-wrap gap-2 p-3">
          <input name="q" defaultValue={searchParams.q} placeholder="Alan ara (örn. fiyat, tutar, plaka)…" className="input !w-72" />
          <select name="g" defaultValue={searchParams.g ?? ''} className="input !w-40"><option value="">Tüm gruplar</option>{PGROUPS.map((g) => <option key={g}>{g}</option>)}</select>
          <select name="m" defaultValue={searchParams.m ?? ''} className="input !w-64"><option value="">Tüm modüller</option>{PMODS.filter((m) => m.tables.length).map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>
          <label className="flex items-center gap-1 text-[12px] text-muted"><input type="checkbox" name="h" value="1" defaultChecked={!!searchParams.h} /> yalnız hassas</label>
          <label className="flex items-center gap-1 text-[12px] text-muted"><input type="checkbox" name="k" value="1" defaultChecked={!!searchParams.k} /> yalnız kurallı</label>
          <button className="btn-ghost">Süz</button>
        </form>
        <section className="card overflow-hidden"><SectionBar title="Alanlar" sub="Alana tıkla: tüm rollerde o alanın erişimi" /><div className="overflow-x-auto p-3">
          <table className="tbl">
            <thead><tr><th>Modül</th><th>Alan</th><th>Teknik ad</th><th>Tip</th><th>Hassas</th><th>Rol kuralları</th><th /></tr></thead>
            <tbody>{rows.slice(0, 500).map((x) => (
              <tr key={x.m.key + x.key}>
                <td className="text-[12px] text-muted">{x.m.group} · {x.m.label}</td>
                <td>{x.label}</td><td className="font-mono text-[11px] text-muted">{x.key}</td><td className="text-[11px] text-muted">{x.type}</td>
                <td>{x.sensitive ? <span className="text-[11px] text-warn">hassas</span> : ''}</td>
                <td className="text-[12px]">{x.rules.map((r) => <span key={r.role_code} className={`me-2 ${r.access === 'hidden' ? 'text-danger' : r.access === 'read' ? 'text-warn' : 'text-ok'}`}>{rn(r.role_code)}: {accLabel(r.access)}</span>)}</td>
                <td><Link href={`/admin/permissions/field?m=${encodeURIComponent(x.m.key)}&f=${encodeURIComponent(x.key)}`} className="text-[12px] text-gold">Düzenle</Link></td>
              </tr>))}</tbody>
          </table>
          {rows.length > 500 && <p className="p-2 text-[12px] text-muted">İlk 500 / {rows.length} gösteriliyor; arama ya da modülle daraltın.</p>}
          {!rows.length && <p className="p-3 text-sm text-muted">Eşleşen alan yok.</p>}
        </div></section>
      </div>
    </div>
  );
}
