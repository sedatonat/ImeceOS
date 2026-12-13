import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { requireAdmin } from '@/lib/session';
import { fieldsOf, modByKey, ACCS } from '@/lib/perms';
import { saveFieldAcrossRoles } from '../actions';

/** Ekran 7 · Alan detayı: tek bir alanın tüm rollerdeki erişimi tek ekranda. */
export default async function FieldDetail({ searchParams }: { searchParams: { m?: string; f?: string } }) {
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
      <PageHead title={f.label} kicker={`Alan · ${m.label} · ${f.key} · ${f.type}${f.sensitive ? ' · hassas' : ''}`}>
        <Link href={`/admin/permissions/fields?m=${encodeURIComponent(m.key)}`} className="btn-ghost">← {m.label} alanları</Link>
      </PageHead>
      <form action={saveFieldAcrossRoles} className="card m-4 sm:m-6 overflow-x-auto p-3">
        <input type="hidden" name="module" value={m.key} /><input type="hidden" name="field" value={f.key} />
        <table className="tbl">
          <thead><tr><th>Rol</th><th className="text-end">Kullanıcı</th><th>Modül yetkisi</th><th>Bu alan</th></tr></thead>
          <tbody>{(roles ?? []).map((r) => {
            const row: any = (mp ?? []).find((x) => x.role_code === r.code);
            const base = !row ? 'Modülü görmez' : row.can_edit || row.can_create ? 'Yazar' : 'Okur';
            const cur = (fp ?? []).find((x) => x.role_code === r.code)?.access ?? '';
            return (
              <tr key={r.code} className={!row ? 'text-muted' : ''}>
                <td><Link href={`/admin/permissions/${r.code}/fields?m=${encodeURIComponent(m.key)}`} className="text-gold">{r.name}</Link></td>
                <td className="text-end">{(ur ?? []).filter((x) => x.role_name === r.code).length}</td>
                <td className="text-[12px]">{base}</td>
                <td><select name={`r:${r.code}`} defaultValue={cur} className="input !w-48 py-1 text-[12px]"><option value="">Modülden ({base})</option>{ACCS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              </tr>);
          })}</tbody>
        </table>
        <div className="mt-3 flex items-center gap-3"><button className="btn-gold">Kaydet</button><span className="text-[12px] text-muted">Kısıt tanımlı olmayan roller tam erişimlidir; kural yalnız modül yetkisi tanımlı rollerde etkilidir.</span></div>
      </form>
    </div>
  );
}
