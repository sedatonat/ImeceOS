import DateField from '@/components/DateField';
import { SectionBar } from '@/components/ui';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireAdmin, displayName } from '@/lib/session';
import { PMODS, ACCS, accLabel, modByKey } from '@/lib/perms';
import { addOverride, removeOverride } from '../actions';

/** Ekran 10 · Kullanıcı istisnaları: rolden bağımsız, kişiye özel modül / alan yetkisi (süreli olabilir). */
export default async function Overrides() {
  const { supabase } = await requireAdmin();
  const [{ data: ov }, { data: people }] = await Promise.all([supabase.from('user_perm_overrides').select('*').order('created_at', { ascending: false }), supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name')]);
  const pn = (id: string) => { const p = people?.find((x) => x.id === id); return p ? displayName(p) : '?'; };
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div>
      <PageHead title="Kullanıcı istisnaları" kicker={`Yetki · ${(ov ?? []).length} istisna · rolün üstünde uygulanır`} />
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-[1fr_340px]">
        <section className="card overflow-hidden"><SectionBar title="İstisnalar" n={(ov ?? []).length} sub="Rolün üstünde uygulanır; süresi geçen üstü çizili" /><div className="overflow-x-auto p-3">
          <table className="tbl">
            <thead><tr><th>Kullanıcı</th><th>Modül</th><th>Alan</th><th>Erişim</th><th>Bitiş</th><th>Not</th><th /></tr></thead>
            <tbody>{(ov ?? []).map((o) => (
              <tr key={o.user_id + o.module + o.field} className={o.expires_on && o.expires_on < today ? 'text-muted line-through' : ''}>
                <td><Link href={`/admin/kullanicilar/${o.user_id}`} className="text-gold">{pn(o.user_id)}</Link></td>
                <td>{modByKey(o.module)?.label ?? o.module}</td><td className="font-mono text-[11px]">{o.field || <span className="font-sans text-muted">tüm modül</span>}</td>
                <td className={o.access === 'hidden' ? 'text-danger' : o.access === 'read' ? 'text-warn' : 'text-ok'}>{o.field ? accLabel(o.access) : ({ hidden: 'Giremez', read: 'Yalnız görür', write: 'Görür + yazar' } as any)[o.access]}</td>
                <td className="text-[12px]">{o.expires_on ?? 'süresiz'}</td><td className="text-[12px] text-muted">{o.note}</td>
                <td><form action={removeOverride}><input type="hidden" name="user_id" value={o.user_id} /><input type="hidden" name="module" value={o.module} /><input type="hidden" name="field" value={o.field} /><button className="text-[12px] text-danger">Kaldır</button></form></td>
              </tr>))}</tbody>
          </table>
          {!ov?.length && <p className="p-3 text-sm text-muted">İstisna yok.</p>}
        </div></section>
        <form action={addOverride} className="card space-y-2 p-4">
          <p className="-mx-4 -mt-4 mb-3 border-b border-border px-4 py-3 text-[14px] font-semibold">Yeni istisna</p>
          <select name="user_id" className="input" required><option value="">Kullanıcı…</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select>
          <select name="module" className="input" required><option value="">Modül…</option>{PMODS.map((m) => <option key={m.key} value={m.key}>{m.group} · {m.label}</option>)}</select>
          <input name="field" placeholder="Alan teknik adı (boşsa tüm modül)" className="input" />
          <select name="access" className="input" required>{ACCS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <label className="block text-[12px] text-muted">Bitiş (boşsa süresiz)<DateField name="expires_on" className="input mt-1" /></label>
          <input name="note" placeholder="Gerekçe (örn. izin vekâleti)" className="input" />
          <button className="btn-gold w-full">Ekle</button>
          <p className="text-[12px] text-muted">Alan adlarını <Link href="/admin/yetki/alanlar" className="text-gold">alan kataloğundan</Link> bulabilirsiniz. Tüm modül için: gizli = giremez, sadece görür = salt okur, görür + yazar = oluşturur ve düzenler.</p>
        </form>
      </div>
    </div>
  );
}
