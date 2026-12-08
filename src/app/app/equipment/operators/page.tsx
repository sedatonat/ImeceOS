import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { CERT, addDays, today } from '@/lib/equipment';
import { Field, Flash, Head, NotInstalled, lookups } from '../ui';
import { addOperator, toggleOperator } from '../actions';

export const dynamic = 'force-dynamic';

/** Operatörler: belge türü, no, bitiş, kullanabildiği sınıflar. Kullanım girişinde belge / sınıf uyumu kontrol edilir (ToolWatch sertifika yönetimi). */
export default async function Operators({ searchParams: sp }: { searchParams: { ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const { data } = await supabase.from('eq_operators').select('*').order('name');
  const t = today(), soon = addDays(t, 60);
  return (
    <div className="min-w-0">
      <Head kicker="operatörler" title="Operatör ve sürücüler" sub="Belgesi süresi geçmiş ya da sınıfa yetkisi olmayan operatörle kullanım girilirse uyarı verilir. Kiralık operatörlü (wet) ekipmanın operatörü de burada tutulur." />
      <Flash sp={sp} />
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[1fr_340px]">
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[860px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{['Ad', 'İşveren', 'Sicil', 'Belge', 'No', 'Bitiş', 'Sınıflar', ''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{(data ?? []).map((o: any) => (
              <tr key={o.id} className={`border-t border-border/70 ${o.is_active ? '' : 'opacity-50'}`}><td className="px-3 py-2">{o.name}</td><td className="px-3 py-2">{o.employer_vendor_id ? L.vn[o.employer_vendor_id] : 'Kendi personelimiz'}</td><td className="px-3 py-2">{o.employee_no ?? '—'}</td>
                <td className="px-3 py-2">{CERT[o.cert_type] ?? o.cert_type ?? '—'}</td><td className="px-3 py-2 font-mono">{o.cert_no ?? '—'}</td>
                <td className={`px-3 py-2 ${o.cert_expires && o.cert_expires < t ? 'text-danger' : o.cert_expires && o.cert_expires < soon ? 'text-warn' : ''}`}>{o.cert_expires ?? '—'}</td>
                <td className="px-3 py-2">{(o.classes ?? []).map((c: string) => L.cls[c]?.name ?? c).join(', ')}</td>
                <td className="px-3 py-2"><form action={toggleOperator.bind(null, o.id, !o.is_active)}><button className="text-[12px] text-gold">{o.is_active ? 'Pasifleştir' : 'Aktifleştir'}</button></form></td></tr>))}</tbody></table>
        </div>
        <form action={addOperator} className="card h-fit space-y-2 p-4">
          <p className="font-semibold">Yeni operatör</p>
          <Field l="Ad soyad"><input name="name" required className="input" /></Field>
          <Field l="İşveren"><select name="employer_vendor_id" className="input"><option value="">Kendi personelimiz</option>{L.vendors.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l="Sicil"><input name="employee_no" className="input" /></Field><Field l="Telefon"><input name="phone" className="input" /></Field>
            <Field l="Belge türü"><select name="cert_type" className="input">{Object.entries(CERT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><Field l="Belge no"><input name="cert_no" className="input" /></Field></div>
          <Field l="Belge bitiş"><DateField name="cert_expires" className="input" /></Field>
          <Field l="Kullanabildiği sınıflar"><select name="classes" multiple size={7} className="input">{L.classes.filter((c: any) => c.grp !== 'TOOL').map((c: any) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></Field>
          <button className="btn-gold w-full">Ekle</button>
        </form>
      </div>
    </div>
  );
}
