import { requireActive } from '@/lib/session';
import { Section } from '@/components/ui';
import Link from 'next/link';
import { KIND, PARTY, PUNCH_CAT, QC, WET_KINDS } from '@/lib/qaqc';
import { F, Flash, Head, NotInstalled } from '../ui';
import { addRootCause, saveSettings, saveWetSettings } from '../actions';

export const dynamic = 'force-dynamic';

const CATS: [string, string][] = [['DESIGN', 'Tasarım'], ['WORKMANSHIP', 'İşçilik'], ['MATERIAL', 'Malzeme'], ['METHOD', 'Yöntem'], ['COORDINATION', 'Koordinasyon'], ['EQUIPMENT', 'Ekipman'], ['ENVIRONMENT', 'Çevre / hava'], ['MANAGEMENT', 'Yönetim']];

/** QA/QC ayarları: müşavir bildirim süresi, punch termin günleri, kalibrasyon uyarısı, yeniden muayene sınırı, kök neden kataloğu. */
export default async function Settings({ searchParams: sp }: { searchParams: { ok?: string; err?: string; p?: string } }) {
  const { supabase } = await requireActive();
  const [{ data: st, error }, { data: rc }, { data: dept }, { data: pjs }] = await Promise.all([
    supabase.from('qc_settings').select('key, value'), supabase.from('qc_root_causes').select('*').order('sort'), supabase.rpc('qc_is_dept'),
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
  ]);
  const pid = sp.p ?? pjs?.[0]?.id;
  const { data: ps } = await supabase.from('qc_project_settings').select('wet_sign_kinds').eq('project_id', pid ?? '').maybeSingle();
  const wet: string[] = ps?.wet_sign_kinds ?? [];
  if (error) return <NotInstalled />;
  const v = Object.fromEntries((st ?? []).map((r: any) => [r.key, r.value])) as Record<string, any>;
  return (
    <div className="min-w-0">
      <Head kicker="ayarlar" title="QA/QC ayarları" sub="Bu değerler proje kalite planına (PQP) ve sözleşme şartnamesine göre ayarlanır. Yalnız Kalite ekibi değiştirebilir." />
      <Flash sp={sp} />
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-2">
        <Section title="Süreler ve sınırlar">
          <form action={saveSettings} className="space-y-4">
            <div><p className="label">Müşavir bildirim süresi (saat)</p><div className="grid grid-cols-4 gap-2">{Object.entries(KIND).map(([k, x]) => <F key={k} l={x.short}><input name={`n_${k}`} defaultValue={v.notice_hours?.[k] ?? ''} inputMode="numeric" className="input" /></F>)}</div>
              <p className="mt-1 text-[11px] text-muted">Körfez projelerinde genellikle 24–48 saat; daha kısa talep “kısa bildirim” olarak işaretlenir.</p></div>
            <div><p className="label">ITP'siz talepte imzası zorunlu taraflar (Kalite her zaman)</p>
              <table className="tbl"><thead><tr><th>Tür</th>{['CONSULTANT', 'CLIENT', 'THIRD'].map((p) => <th key={p} className="text-center">{PARTY[p]}</th>)}</tr></thead>
                <tbody>{Object.entries(KIND).map(([k, x]) => <tr key={k}><td>{x.short}</td>{['CONSULTANT', 'CLIENT', 'THIRD'].map((p) => <td key={p} className="text-center"><input type="checkbox" name={`p_${k}_${p}`} defaultChecked={(v.default_parties?.[k] ?? []).includes(p)} className="h-4 w-4" /></td>)}</tr>)}</tbody></table>
              <p className="mt-1 text-[11px] text-muted">ITP'ye bağlı talepte taraflar faaliyetin H / W kodlarından gelir. Kullanıcının tarafı DCC firma üyeliğinden belirlenir (müşavir firması → müşavir).</p></div>
            <div><p className="label">Punch termini (gün)</p><div className="grid grid-cols-3 gap-2">{Object.keys(PUNCH_CAT).map((c) => <F key={c} l={`Kategori ${c}`}><input name={`d_${c}`} defaultValue={v.punch_due_days?.[c] ?? ''} inputMode="numeric" className="input" /></F>)}</div></div>
            <div className="grid grid-cols-2 gap-2">
              <F l="Kalibrasyon uyarısı (gün kala)"><input name="cal_warn_days" defaultValue={v.cal_warn_days ?? 30} inputMode="numeric" className="input" /></F>
              <F l="Yeniden muayene sınırı"><input name="reinspect_limit" defaultValue={v.reinspect_limit ?? 3} inputMode="numeric" className="input" /></F>
            </div>
            <p className="text-[11px] text-muted">Aynı faaliyet bu kadar kez C alırsa NCR açılması zorunlu olur.</p>
            <button className="btn-gold" disabled={!dept}>Kaydet</button>
          </form>
        </Section>
        <Section title="Islak imzalı form" sub="Dijital imza her zaman geçerli. Sözleşme ya da işveren kâğıt form istiyorsa Kalite burada proje bazında zorunlu tutar; tek kayıtta da açıp kapatabilir.">
          <form className="mb-3 flex gap-2"><select name="p" defaultValue={pid} className="input">{(pjs ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select><button className="btn-ghost">Seç</button></form>
          <form action={saveWetSettings} className="space-y-2"><input type="hidden" name="project_id" value={pid ?? ''} />
            {WET_KINDS.map(([k, l]) => <label key={k} className="flex items-center gap-2 text-[13px]"><input type="checkbox" name={`w_${k}`} defaultChecked={wet.includes(k)} className="h-4 w-4" />{l}</label>)}
            <p className="text-[11px] text-muted">Zorunlu türde sonuç A/B olunca kayıt “ıslak imza bekleniyor”a geçer; taranmış form (PDF / foto) Kalite ya da müşavir / işveren tarafından yüklenince kapanır. Bekleyen form teslim sertifikasını engeller. Sertifikada tutanak yüklenmeden kabul imzası atılamaz. Ayar değişikliği eski kapalı kayıtları yeniden açmaz.</p>
            <button className="btn-gold" disabled={!dept || !pid}>Kaydet</button>
          </form>
        </Section>
        <Section title="Dış kullanıcılar" sub="Müşavir, işveren, taşeron, tedarikçi ve resmi kurum kullanıcılarını tek tek ya da toplu davet edin.">
          <Link href={`${QC}/invites`} className="btn-ghost">Davetler →</Link>
        </Section>
        <Section title="Kök neden kataloğu" sub="NCR, punch, CAR ve öğrenilmiş derslerde ortak; tekrar eden sorunları kategoriye göre süzmek için" pad={false}>
          <table className="tbl"><tbody>{(rc ?? []).map((r: any) => <tr key={r.code} className={r.is_active ? '' : 'opacity-50'}><td className="code">{r.code}</td><td className="text-[12px] text-muted">{CATS.find(([k]) => k === r.category)?.[1]}</td><td>{r.name}</td></tr>)}</tbody></table>
          <form action={addRootCause} className="grid gap-2 border-t border-border/70 p-4 sm:grid-cols-[100px_150px_1fr_auto] sm:items-end">
            <F l="Kod"><input name="code" required className="input" placeholder="WRK-04" /></F>
            <F l="Kategori"><select name="category" className="input">{CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
            <F l="Ad"><input name="name" required className="input" /></F>
            <button className="btn-ghost" disabled={!dept}>Ekle</button>
          </form>
        </Section>
      </div>
    </div>
  );
}
