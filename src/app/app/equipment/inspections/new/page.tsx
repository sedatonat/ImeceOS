import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { INSP_KIND, addDays, today } from '@/lib/equipment';
import { Field, Flash, Head, NotInstalled, lookups } from '../../ui';
import { addInspection } from '../../actions';

export const dynamic = 'force-dynamic';

/** Telefonda kullanılacak kontrol listesi: büyük dokunma alanları, sınıfın maddeleri, uygun değilse not. */
export default async function NewInspection({ searchParams: sp }: { searchParams: { asset?: string; kind?: string; err?: string } }) {
  const { supabase, profile } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const { data: as } = await supabase.from('eq_assets').select('id, code, name, class_code, hour_meter').neq('status', 'DISPOSED').order('code');
  const a = (as ?? []).find((x: any) => x.id === sp.asset);
  const kind = sp.kind ?? 'DAILY';
  const c = a ? L.cls[a.class_code] : null;
  const items: string[] = kind === 'PERIODIC' ? [] : (c?.checklist ?? []).length ? c.checklist : ['Genel görsel kontrol', 'Sızıntı / kaçak', 'Emniyet donanımı'];
  const me = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || profile.email;
  return (
    <div className="min-w-0">
      <Head kicker="muayene" title={a ? `${a.code} · ${INSP_KIND[kind]}` : 'Kontrol gir'} />
      <Flash sp={sp} />
      {!a ? (
        <form className="mx-auto max-w-md space-y-3 p-6">
          <Field l="Ekipman"><select name="asset" className="input !py-3 text-base">{(as ?? []).map((x: any) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></Field>
          <Field l="Kontrol türü"><select name="kind" className="input !py-3 text-base">{Object.entries(INSP_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <button className="btn-gold w-full !py-3">Devam</button>
        </form>
      ) : (
        <form action={addInspection} className="mx-auto max-w-md space-y-3 p-6">
          <input type="hidden" name="asset_id" value={a.id} /><input type="hidden" name="kind" value={kind} /><input type="hidden" name="back" value={`/app/equipment/assets/${a.code}?tab=insp`} />
          <p className="text-[13px] text-muted">{a.name} · {c?.name}</p>
          <div className="grid grid-cols-2 gap-2"><Field l="Tarih"><DateField name="insp_date" defaultValue={today()} className="input" /></Field><Field l="Sayaç"><input name="meter" defaultValue={a.hour_meter ?? ''} inputMode="decimal" className="input" /></Field></div>
          <Field l={kind === 'PERIODIC' ? 'Yetkili kişi' : 'Kontrol eden'}><input name="inspector" defaultValue={kind === 'PERIODIC' ? '' : me} className="input" /></Field>
          {kind === 'PERIODIC' ? (
            <>
              <Field l="Kuruluş"><select name="company" className="input">{L.vendors.filter((v: any) => v.vendor_type === 'service').map((v: any) => <option key={v.id}>{v.name}</option>)}</select></Field>
              <div className="grid grid-cols-2 gap-2"><Field l="Rapor no"><input name="report_no" required className="input" /></Field><Field l="Sonraki kontrol"><DateField name="next_due" defaultValue={addDays(today(), 30 * (c?.periodic_months ?? 12))} className="input" /></Field></div>
              <Field l="Sonuç"><select name="result" className="input"><option value="PASS">Uygun</option><option value="PASS_NOTES">Hafif kusurlu · uygun</option><option value="FAIL">Ağır kusur · kullanılamaz</option></select></Field>
              <p className="text-[11px] text-muted">Aralık sınıf ayarından gelir ({c?.periodic_months ?? '—'} ay). Aralık ve kapsam mevzuata ve ekipman standardına göre doğrulanmalıdır.</p>
            </>
          ) : (
            <div className="space-y-2">{items.map((it, i) => (
              <div key={i} className="card p-3">
                <input type="hidden" name="item" value={it} />
                <label className="flex items-center justify-between gap-3 text-[15px]"><span>{it}</span><input type="checkbox" name={`ok_${i}`} defaultChecked className="h-7 w-7 accent-[rgb(var(--c-gold))]" /></label>
                <input name={`note_${i}`} className="input mt-2 !py-1.5 text-[12px]" placeholder="Uygun değilse ne gördünüz?" />
              </div>))}</div>
          )}
          <Field l="Not"><textarea name="note" rows={2} className="input" /></Field>
          <button className="btn-gold w-full !py-3 text-base">Kaydet</button>
          {kind !== 'PERIODIC' && <p className="text-[11px] text-muted">İşaretini kaldırdığınız her madde uygun değil sayılır. Bir madde: notlu uygun; iki ve üzeri: RET (ekipman kilitlenir, iş emri açılır).</p>}
        </form>
      )}
    </div>
  );
}
