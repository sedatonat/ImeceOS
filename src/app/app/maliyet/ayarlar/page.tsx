import { PageHead } from '@/components/Shell';
import { Field, FormSection, Pill, Section } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { COST_TYPES, loadProjects } from '@/lib/finance';
import { CostNav, ProjectBar } from '../nav';
import { saveCompanyCurrency, saveFinSettings } from '../fin-actions';

/** Proje finans ayarları: raporlama para birimi, yedek akçe WPS'i, varsayılan teminat/avans/KDV, bütçe kilidi durumu; maliyet türleri. */
export default async function Ayarlar({ searchParams }: { searchParams: { p?: string } }) {
  const { supabase, profile } = await requireActive();
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const [{ data: st }, { data: wps }, { data: ct }, { data: co }, { data: rates }] = await Promise.all([
    supabase.from('fin_settings').select('*').eq('project_id', pid).maybeSingle(),
    supabase.from('wps_nodes').select('code, name').order('code'),
    supabase.from('fin_cost_types').select('*').order('sort'),
    supabase.from('fin_company_settings').select('*').maybeSingle(),
    supabase.from('exchange_rates').select('currency, rate_try, rate_date').order('rate_date', { ascending: false }).limit(200),
  ]);
  const curs = Array.from(new Set(['TRY', 'EUR', 'USD', ...(rates ?? []).map((r) => r.currency)]));
  const last = new Map<string, any>(); for (const r of rates ?? []) if (!last.has(r.currency)) last.set(r.currency, r);
  const noRate = (c?: string | null) => !!c && c !== 'TRY' && !last.has(c);
  return (
    <div>
      <PageHead title="Finans ayarları" kicker="Proje başına · yedek akçe · varsayılan kesintiler · maliyet türleri" />
      <CostNav at="/app/maliyet/ayarlar" p={pid} />
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} />
        <form action={saveFinSettings} className="card px-5">
          <input type="hidden" name="project_id" value={pid} />
          <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
          <FormSection n={1} title="Genel" hint="Raporlar varsayılan olarak proje para biriminde açılır; her raporda firma raporlama para birimine ya da TRY'ye geçilebilir (C-17). Çevirme son girilen kurla yapılır.">
            <Field label="Proje para birimi" hint={noRate(st?.currency) ? 'Bu para biriminin kuru girilmemiş; raporlar TRY gösterir.' : undefined}><select name="currency" defaultValue={st?.currency ?? 'TRY'} className="input">{curs.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
            <Field label="İşveren"><input name="client_name" defaultValue={st?.client_name ?? ''} className="input" /></Field>
          </FormSection>
          <FormSection n={2} title="Yedek akçe" hint="Kapsam içi değişiklik olayından üretilen bütçe değişikliği, maliyeti bu WPS'ten düşer (transfer, toplam 0).">
            <Field label="Yedek akçe WPS'i"><input name="contingency_wps" list="wps" defaultValue={st?.contingency_wps ?? ''} className="input font-mono" /></Field>
            <Field label="Bütçe kilidi">{st?.budget_locked ? <Pill tone="ok">Kilitli · {fmtDateTime(st.locked_at)}</Pill> : <Pill tone="warn">Açık</Pill>}</Field>
          </FormSection>
          <FormSection n={3} title="Varsayılan kesintiler" hint="Yeni işveren sözleşmesinde öneri olarak kullanılır." cols={3}>
            <Field label="Teminat %"><input name="retention_pct" defaultValue={st?.retention_pct ?? 5} className="input" /></Field>
            <Field label="Avans %"><input name="advance_pct" defaultValue={st?.advance_pct ?? 0} className="input" /></Field>
            <Field label="KDV %"><input name="vat_pct" defaultValue={st?.vat_pct ?? 20} className="input" /></Field>
          </FormSection>
          <div className="py-4"><button className="btn-gold">Kaydet</button></div>
        </form>
        <Section title="Firma raporlama para birimi ve kur yöntemi (C-17, C-20)" sub="Tüm projeler için ortak · kapalı dönem (CVR) ve aylık tahmin görüntüleri seçilen yöntemle çevrilir; her raporda değiştirilebilir">
          <form action={saveCompanyCurrency} className="flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-muted">Para birimi<select name="reporting_currency" defaultValue={co?.reporting_currency ?? 'EUR'} className="input !w-32" disabled={profile.role !== 'admin'}>{curs.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
            <label className="text-[11px] text-muted">Geçmiş dönem rakamları (varsayılan)<select name="fx_mode" defaultValue={co?.fx_mode ?? 'current'} className="input !w-56" disabled={profile.role !== 'admin'}><option value="current">Bugünkü kurla</option><option value="period">Dönem sonu kuruyla</option></select></label>
            <button className="btn-ghost" disabled={profile.role !== 'admin'}>Kaydet{profile.role !== 'admin' ? ' (admin)' : ''}</button>
            <span className="text-[12px] text-muted">{co?.reporting_currency && last.has(co.reporting_currency) ? `Son kur: 1 ${co.reporting_currency} = ${Number(last.get(co.reporting_currency).rate_try).toLocaleString('tr-TR')} TRY (${last.get(co.reporting_currency).rate_date})` : 'Kur girilmemiş: Tanımlar → Döviz kurları'}</span>
          </form>
        </Section>
        <Section title="Maliyet türleri (C-02)" sub="Kod İngilizce tabandan, ad çeviridir · PO tipinden türetme: SC → SUB, SO → SRV, diğer → MAT" pad={false}>
          <table className="tbl min-w-full"><thead><tr><th>Kod</th><th>Türkçe</th><th>English</th></tr></thead>
            <tbody>{(ct?.length ? ct : COST_TYPES.map(([code, name]) => ({ code, name, name_en: '' }))).map((c: any) => <tr key={c.code}><td className="code text-gold">{c.code}</td><td>{c.name}</td><td className="text-muted">{c.name_en}</td></tr>)}</tbody></table>
        </Section>
      </div>
    </div>
  );
}
