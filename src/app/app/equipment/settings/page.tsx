import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { BASIS, CERT, DOC_TYPE, GROUPS, rateLabel, rates } from '@/lib/equipment';
import { Field, Flash, Head, NotInstalled, lookups } from '../ui';
import { saveClass, saveSettings } from '../actions';

export const dynamic = 'force-dynamic';

/** Departman ayarları: sınıf bazında iç kira, bakım aralığı, yasal kontrol aralığı, zorunlu belgeler ve günlük kontrol listesi. */
export default async function Settings({ searchParams: sp }: { searchParams: { c?: string; ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [st, tm] = await Promise.all([supabase.from('eq_settings').select('*'), supabase.from('teams').select('code, name, scope').eq('department', 'EQUIPMENT').order('code')]);
  const S = Object.fromEntries((st.data ?? []).map((x: any) => [x.key, x.value]));
  const c = L.cls[sp.c ?? ''] ?? L.classes[0];
  return (
    <div className="min-w-0">
      <Head kicker="ayarlar" title="Makina Ekipman ayarları" sub="Oran değişikliği yalnız yeni tahsislere uygulanır: açık tahsis oranı, tahsis anındaki değerle kalır (proje bütçesi sürpriz yaşamaz)." />
      <Flash sp={sp} />
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[300px_1fr_320px]">
        <nav className="card h-fit p-2">{Object.entries(GROUPS).map(([g, gl]) => (
          <div key={g} className="mb-2"><p className="kicker px-2 py-1">{gl}</p>{L.classes.filter((x: any) => x.grp === g).map((x: any) => (
            <Link key={x.code} href={`?c=${x.code}`} className={`flex justify-between rounded-lg px-2 py-1.5 text-[13px] ${x.code === c?.code ? 'bg-surface-2 font-semibold' : 'hover:bg-surface-2'}`}><span>{x.code} · {x.name}</span><span className="text-[11px] text-muted">{rateLabel(rates({}, x))}</span></Link>))}</div>))}</nav>
        {c && (
          <form action={saveClass.bind(null, c.code)} className="card space-y-3 p-4">
            <p className="font-semibold">{c.code} · {c.name}</p>
            <div className="grid gap-2 md:grid-cols-3">
              <Field l="Ad" className="md:col-span-2"><input name="name" defaultValue={c.name} className="input" /></Field>
              <Field l="Kira esası"><select name="charge_basis" defaultValue={c.charge_basis} className="input">{['HOUR', 'DAY', 'MONTH'].map((k) => <option key={k} value={k}>{BASIS[k]}</option>)}</select></Field>
              <Field l="Saatlik"><input name="rate_hour" defaultValue={c.rate_hour ?? ''} className="input" /></Field><Field l="Bekleme / sa"><input name="rate_standby_hour" defaultValue={c.rate_standby_hour ?? ''} className="input" /></Field><Field l="Vardiya saati (kullanım oranı)"><input name="shift_hours" defaultValue={c.shift_hours} className="input" /></Field>
              <Field l="Günlük"><input name="rate_day" defaultValue={c.rate_day ?? ''} className="input" /></Field><Field l="Aylık"><input name="rate_month" defaultValue={c.rate_month ?? ''} className="input" /></Field><Field l="Para birimi"><input disabled value={c.currency} className="input" /></Field>
              <Field l="PM aralığı (saat)"><input name="pm_hours" defaultValue={c.pm_hours ?? ''} className="input" /></Field><Field l="PM aralığı (gün)"><input name="pm_days" defaultValue={c.pm_days ?? ''} className="input" /></Field><Field l="Yasal periyodik kontrol (ay)"><input name="periodic_months" defaultValue={c.periodic_months ?? ''} className="input" /></Field>
            </div>
            <Field l="Operatörde aranan belge"><select name="operator_cert" defaultValue={c.operator_cert ?? ''} className="input"><option value="">Aranmaz</option>{Object.entries(CERT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <div><span className="label">Zorunlu belgeler (eksik / süresi geçmişse kilit)</span><div className="grid gap-1 sm:grid-cols-2">{Object.entries(DOC_TYPE).filter(([k]) => !['OPERATOR_CERT', 'OTHER', 'MANUAL', 'WARRANTY'].includes(k)).map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="required_docs" value={k} defaultChecked={(c.required_docs ?? []).includes(k)} /> {l}</label>))}</div></div>
            <Field l="Günlük kontrol listesi (her satır bir madde)"><textarea name="checklist" rows={7} defaultValue={(c.checklist ?? []).join('\n')} className="input" /></Field>
            <p className="text-[11px] text-muted">Yasal kontrol aralıkları ve kapsamı İş Ekipmanlarının Kullanımında Sağlık ve Güvenlik Şartları Yönetmeliği EK-III ve ilgili standarda göre firmanın İSG birimiyle doğrulanmalıdır; buradaki değerler varsayılandır.</p>
            <button className="btn-gold">Sınıfı kaydet</button>
          </form>
        )}
        <div className="space-y-4">
          <form action={saveSettings} className="card space-y-2 p-4">
            <p className="font-semibold">Genel</p>
            <div className="grid grid-cols-2 gap-2"><Field l="Yakıt fiyatı / lt"><input name="fuel_amount" defaultValue={S.fuel_price?.amount ?? ''} className="input" /></Field><Field l="PB"><input name="fuel_currency" defaultValue={S.fuel_price?.currency ?? 'EUR'} className="input" /></Field></div>
            <Field l="Belge uyarı süresi (gün)"><input name="expiry_warn_days" defaultValue={S.expiry_warn_days ?? 30} className="input" /></Field>
            <div className="grid grid-cols-2 gap-2"><Field l="Atıl: son N gün"><input name="idle_days" defaultValue={S.idle_rule?.days ?? 7} className="input" /></Field><Field l="ort. sa / gün altı"><input name="idle_avg" defaultValue={S.idle_rule?.avg_hours ?? 2} className="input" /></Field></div>
            <button className="btn-gold w-full">Kaydet</button>
          </form>
          <section className="card space-y-2 p-4 text-[13px]">
            <p className="font-semibold">Departman ekipleri</p>
            <p className="text-muted">Filo, oran, bakım, belge ve iç kira yazma yetkisi bu ekiplerin üyelerinde ve adminlerdedir (O-01: merkez + proje ekibi). Diğer kullanıcılar talep, kullanım, muayene, arıza bildirimi ve alet zimmeti yapar.</p>
            <ul>{(tm.data ?? []).map((x: any) => <li key={x.code}>· <b>{x.code}</b> {x.name} <span className="text-muted">({x.scope === 'central' ? 'merkez' : 'proje'})</span></li>)}</ul>
            <Link href="/app/ekipler" className="text-gold">Ekip üyelerini düzenle →</Link>
          </section>
        </div>
      </div>
    </div>
  );
}
