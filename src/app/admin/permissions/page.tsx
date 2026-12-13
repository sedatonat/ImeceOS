import { SectionBar } from '@/components/ui';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireAdmin, displayName } from '@/lib/session';
import { PMODS } from '@/lib/perms';
import { saveRole } from './actions';

/** Ekran 3 · Roller: erişim rolleri, kullanıcı / modül / alan kuralı sayıları, yeni rol ve kopyalama. */
export default async function Roles() {
  const { supabase } = await requireAdmin();
  const [{ data: roles }, { data: ur }, { data: mp }, { data: fp }, { data: people }] = await Promise.all([
    supabase.from('access_roles').select('*').order('name'), supabase.from('user_roles').select('*'), supabase.from('role_module_perms').select('role_code, module, can_edit, can_create'),
    supabase.from('role_field_perms').select('role_code, access'), supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
  ]);
  const name = (id: string) => { const p = people?.find((x) => x.id === id); return p ? displayName(p) : '?'; };
  return (
    <div>
      <PageHead title="Roller ve yetkiler" kicker={`Admin · ${roles?.length ?? 0} rol · ${PMODS.length} modül`} />
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-[1fr_320px]">
        <section className="card overflow-hidden"><SectionBar title="Roller" n={roles?.length ?? 0} sub="Rol adına tıkla: modül ve alan yetkileri" /><div className="overflow-x-auto p-3">
          <table className="tbl">
            <thead><tr><th>Rol</th><th>Kullanıcılar</th><th className="text-end">Görebildiği modül</th><th className="text-end">Yazabildiği</th><th className="text-end">Alan kuralı</th><th>Durum</th><th /></tr></thead>
            <tbody>{(roles ?? []).map((r) => {
              const users = (ur ?? []).filter((x) => x.role_name === r.code);
              const mods = (mp ?? []).filter((x) => x.role_code === r.code);
              const fr = (fp ?? []).filter((x) => x.role_code === r.code);
              return (
                <tr key={r.code}>
                  <td><Link href={`/admin/permissions/${r.code}`} className="text-gold">{r.name}</Link><span className="block text-[11px] text-muted">{r.code}{r.is_system && ' · onay matrisi rolü'}</span></td>
                  <td className="text-[12px]">{users.length ? users.slice(0, 3).map((u) => name(u.user_id)).join(', ') + (users.length > 3 ? ` +${users.length - 3}` : '') : <span className="text-muted">—</span>}</td>
                  <td className="text-end">{mods.length}</td>
                  <td className="text-end">{mods.filter((m) => m.can_edit || m.can_create).length}</td>
                  <td className="text-end">{fr.length ? <span>{fr.filter((x) => x.access === 'hidden').length} gizli · {fr.filter((x) => x.access === 'read').length} okur</span> : '—'}</td>
                  <td>{mods.length ? <span className="text-[12px] text-ok">Kısıtlı profil</span> : <span className="text-[12px] text-muted">Tanımsız (tam erişim)</span>}</td>
                  <td className="whitespace-nowrap text-[12px]"><Link href={`/admin/permissions/${r.code}`} className="text-gold">Modüller</Link> · <Link href={`/admin/permissions/${r.code}/fields`} className="text-gold">Alanlar</Link></td>
                </tr>);
            })}</tbody>
          </table>
        </div></section>
        <aside className="space-y-4">
          <form action={saveRole} className="card space-y-2 p-4">
            <p className="-mx-4 -mt-4 mb-3 border-b border-border px-4 py-3 text-[14px] font-semibold">Yeni rol</p>
            <input name="name" placeholder="Ad (örn. Saha şefi)" className="input" required />
            <input name="code" placeholder="Kod (örn. site_chief)" className="input" required />
            <textarea name="description" placeholder="Açıklama" rows={2} className="input" />
            <label className="block text-[12px] text-muted">Yetkileri kopyala
              <select name="copy_from" className="input mt-1"><option value="">— boş başla —</option>{(roles ?? []).map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}</select></label>
            <button className="btn-gold w-full">Oluştur</button>
          </form>
          <div className="card space-y-2 p-4 text-[12px] text-muted">
            <p className="font-semibold text-ink">Nasıl çalışır?</p>
            <p>Bir rol en az bir modül yetkisi aldığında “kısıtlı profil” olur. Kullanıcının rollerinden biri kısıtlıysa, yalnız rollerinde açık olan modülleri görür; birden çok rol varsa yetkiler birleşir (en geniş olan geçerli).</p>
            <p>Alan kuralı modül yetkisini yalnız daraltır: modülde düzenleme yetkisi olan rol bir alanı “sadece görür” ya da “gizli” yapabilir.</p>
            <p>Kullanıcı istisnası rolün üstündedir. Admin hesabı her şeyi görür.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
