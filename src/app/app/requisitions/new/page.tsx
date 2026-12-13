import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Field, FormBar, FormSection } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { URGENCY } from '@/lib/grids';
import { createMr } from '../actions';

export default async function NewMr() {
  const { supabase, user } = await requireActive();
  const [{ data: projects }, { data: divs }, { data: coms }, { data: blios }, { data: cats }, { data: people }, { data: wps }, { data: units }] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('divisions').select('code, name').order('code'),
    supabase.from('commodity_codes').select('code, name').eq('is_active', true).order('code'),
    supabase.from('budget_items').select('code, name').order('code'),
    supabase.from('category_codes').select('code, name').eq('is_active', true).order('code'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
    supabase.from('wps_nodes').select('code, name').order('code').limit(2000),
    supabase.from('units').select('code, name').order('code'),
  ]);
  return (
    <div>
      <PageHead title="Yeni malzeme talebi" back={{ href: '/app/requisitions', label: 'Malzeme talepleri' }} kicker="Numara Job-Div-Tip-Emtia-Sıra olarak otomatik verilir" />
      <form action={createMr} className="mx-auto grid max-w-6xl gap-6 px-4 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
        {/* Felsefe 2: az alanla kaydet, sonra tamamla. Görünen: başlık, proje ve isteğe bağlı ilk kalem; gerisi "Ek bilgiler"de. */}
        <FormSection n={1} title="Ne istiyorsunuz?" hint="Kısa ve aranabilir bir başlık yazın, projeyi seçin. Gerisini sonra tamamlayabilirsiniz.">
          <Field label="Başlık" required wide><input name="title" required placeholder="ör. Temel betonu C30/37 — B blok" className="input" autoFocus /></Field>
          <Field label="Proje (Job)" required wide>
            <select name="project_id" required defaultValue="" className="input">
              <option value="" disabled>Proje seçin</option>
              {(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}
            </select>
          </Field>
        </FormSection>
        <FormSection n={2} title="İlk kalem" hint="İsteğe bağlı. Tanım, miktar ve birim yeter; stok kodu, maliyet kodu ve fiyat kalem listesinde eklenir." cols={3}>
          <Field label="Tanım"><input name="line_description" placeholder="ör. Hazır beton C30/37" className="input" /></Field>
          <Field label="Miktar"><input name="line_qty" inputMode="decimal" placeholder="ör. 120" className="input" /></Field>
          <Field label="Birim"><select name="line_unit" defaultValue="EA" className="input">{(units ?? []).map((u) => <option key={u.code} value={u.code}>{u.code} · {u.name}</option>)}</select></Field>
        </FormSection>
        <details className="group border-t border-border/70 py-4">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-[14px] font-semibold"><span aria-hidden className="text-muted transition group-open:rotate-90">›</span>Ek bilgiler <span className="text-[12px] font-normal text-muted">WPS, ROS, aciliyet, tip, bütçe kalemi, talep sahibi</span></summary>
          <div className="mt-4">
          <FormSection title="Nereye bağlı?" hint="Satın alma WPS'ten başlar (P-01): onaya göndermeden önce WPS'i girmeniz önerilir. BLIO onaya çıkınca kilitlenir; kalemlerde yalnız bu BLIO'nun maliyet kodları seçilir.">
            <Field label="WPS" hint="İş paketi kodu, ör. 03.2.1"><input name="wps_code" list="dl-wps" autoComplete="off" className="input font-mono" /><datalist id="dl-wps">{(wps ?? []).map((w: any) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist></Field>
            <Field label="B.L.I.O (bütçe kalemi)"><select name="budget_item" className="input"><option value="">—</option>{(blios ?? []).map((b) => <option key={b.code} value={b.code}>{b.code} · {b.name}</option>)}</select></Field>
          </FormSection>
          <FormSection title="Ne zaman ve ne kadar acil?" hint="ROS: malzemenin sahada olması gereken tarih. Acil ve kritik taleplerde gerekçe zorunludur.">
            <Field label="ROS (sahada gerekli)"><DateField name="ros_date" className="input" /></Field>
            <Field label="Aciliyet"><select name="urgency" className="input">{URGENCY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Aciliyet gerekçesi" wide><input name="urgency_reason" placeholder="Yalnız acil / kritikte" className="input" /></Field>
          </FormSection>
          <FormSection title="Tür ve açıklama">
            <Field label="Tip"><select name="mr_type" className="input"><option value="MR">MR · malzeme</option><option value="SR">SR · hizmet</option><option value="SC">SC · taşeron</option><option value="EQ">EQ · ekipman</option></select></Field>
            <Field label="Kategori"><select name="category_code" className="input"><option value="">—</option>{(cats ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</select></Field>
            <Field label="Açıklama" wide><textarea name="remarks" rows={3} placeholder="Teknik şartlar, marka tercihi, teslim notları" className="input" /></Field>
          </FormSection>
          <FormSection title="Talep sahibi ve numara" hint="Sıra numarası aynı job, bölüm, tip ve emtiadaki talepler arasında verilir." cols={3}>
            <Field label="Talep sahibi" wide><select name="originator" defaultValue={user.id} className="input">{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select></Field>
            <Field label="Bölüm (Div)"><select name="division" defaultValue="200" className="input">{(divs ?? []).map((d) => <option key={d.code} value={d.code} title={d.name}>{d.code} · {d.name}</option>)}</select></Field>
            <Field label="Emtia"><select name="commodity" defaultValue="GEN" className="input">{(coms ?? []).map((c) => <option key={c.code} value={c.code} title={c.name}>{c.code} · {c.name}</option>)}</select></Field>
            <Field label="Özel not" hint="Yalnız iç ekip görür"><input name="private_note" className="input" /></Field>
          </FormSection>
          </div>
        </details>
        </div>
        {/* Pinterest form pinlerinin çoğunda formun sağında özet/süreç kartı var (Tur 48c, 27 pin) */}
        <aside className="hidden lg:block">
          <div className="sticky top-6 space-y-4">
            <div className="card p-4">
              <p className="text-[13px] font-semibold">Bu talep nereye gidecek?</p>
              <ol className="mt-3 space-y-3 text-[13px]">
                {[['Talep', 'Şimdi: başlık, proje, ilk kalem'], ['Kalemler', 'Malzeme / hizmet satırları'], ['Onay', 'Onay zinciri sırayla'], ['RFQ', 'Satın alma teklif toplar'], ['Sipariş', 'PO ve teslim takibi']].map(([t, d], i) => (
                  <li key={t} className="flex gap-3"><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${i === 0 ? 'bg-gold text-on-gold' : 'border border-border text-muted'}`}>{i + 1}</span><span><span className="block font-medium">{t}</span><span className="block text-[12px] text-muted">{d}</span></span></li>))}
              </ol>
            </div>
            {/* Sunucudaki kuralla aynı liste (createMr): başlık, proje; acil/kritikte gerekçe; ilk kalem yazıldıysa miktar. */}
            <div className="card p-4 text-[12px] text-muted">
              <p className="mb-2 text-[13px] font-semibold text-ink">Zorunlu bilgiler</p>
              <ul className="list-disc space-y-1 ps-4"><li>Başlık ve proje</li><li>Acil / kritik ise gerekçe</li><li>İlk kalem yazıldıysa miktarı</li></ul>
              <p className="mb-1 mt-3 text-[13px] font-semibold text-ink">Önerilen</p>
              <ul className="list-disc space-y-1 ps-4"><li>WPS (satın alma WPS'ten başlar)</li><li>ROS tarihi</li></ul>
            </div>
          </div>
        </aside>
        <div className="lg:col-span-2">
        <FormBar note="Oluşturduktan sonra kalemleri ekleyip onaya gönderirsiniz."><a href="/app/requisitions" className="btn-ghost">Vazgeç</a><button className="btn-gold">Talebi oluştur →</button></FormBar>
        </div>
      </form>
    </div>
  );
}
