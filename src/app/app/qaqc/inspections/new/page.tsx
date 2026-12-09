import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Field, FormBar, FormSection } from '@/components/ui';
import { DISC, KIND, QC, addDays, isHold, today } from '@/lib/qaqc';
import { Flash, Head, LocSelect, NotInstalled, Point, VendorSelect, lookups } from '../../ui';
import { createInspection } from '../../actions';

export const dynamic = 'force-dynamic';

/** Muayene talebi formu. ITP faaliyeti seçilirse tür, kontrol listesi, firma ve WPS ondan gelir; önceki bekleme noktaları gösterilir. */
export default async function NewInspection({ searchParams: sp }: { searchParams: { kind?: string; activity?: string; loc?: string; p?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const kind = sp.kind && KIND[sp.kind] ? sp.kind : 'WIR';
  const [it, ac, cl, po, rv, st, dept] = await Promise.all([
    supabase.from('qc_itps').select('id, number, title, project_id, status').eq('is_template', false).in('status', ['APPROVED', 'APPROVED_NOTES']).order('number'),
    supabase.from('qc_itp_activities').select('id, itp_id, seq, activity, form_type, p_qc, p_consultant, p_client, p_third').order('seq'),
    supabase.from('qc_checklists').select('id, code, name, form_type').eq('is_active', true).order('code'),
    kind === 'MIR' ? supabase.from('po_lines_r').select('id, po_id, item_no, description, qty, unit, po:po_id(number, project_id, vendor_id)').eq('deleted', false).limit(400) : Promise.resolve({ data: [] as any[] }),
    supabase.from('dc_revisions').select('id, rev, document:document_id(number, title, project_id, discipline)').eq('state', 'current').limit(500),
    supabase.from('qc_settings').select('value').eq('key', 'notice_hours').maybeSingle(),
    supabase.rpc('qc_is_dept'),
  ]);
  const itps = it.data ?? [], acts = (ac.data ?? []).filter((a: any) => itps.some((i: any) => i.id === a.itp_id));
  const sel = acts.find((a: any) => a.id === sp.activity);
  const prior = sel ? acts.filter((a: any) => a.itp_id === sel.itp_id && Number(a.seq) < Number(sel.seq) && isHold(a)) : [];
  const { data: passed } = prior.length ? await supabase.from('qc_activity_status').select('activity_id, location_id, result').in('activity_id', prior.map((a: any) => a.id)) : { data: [] as any[] };
  const hrs = (st.data?.value as any)?.[kind] ?? 24;
  const minDate = new Date(Date.now() + hrs * 3600e3).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

  return (
    <div className="min-w-0">
      <Head kicker="yeni talep" title={`${KIND[kind].l} talebi`} sub={KIND[kind].desc} />
      <Flash sp={sp} />
      <div className="flex flex-wrap gap-1.5 px-4 pt-4 sm:px-6">{Object.entries(KIND).map(([k, v]) => <Link key={k} href={`${QC}/inspections/new?kind=${k}`} className={`rounded-full px-3 py-1.5 text-[13px] ${k === kind ? 'bg-ink font-medium text-canvas' : 'bg-surface-2 text-muted'}`}>{v.short} · {v.l}</Link>)}</div>
      <form action={createInspection} className="px-4 sm:px-6">
        <input type="hidden" name="kind" value={kind} />
        <FormSection n={1} title="ITP faaliyeti" hint="Onaylı ITP'deki faaliyeti seçin: tür, kontrol listesi, firma ve WPS ondan gelir. Önceki bekleme noktası (H) aynı lokasyonda A/B almadıysa talep gönderilemez.">
          <Field label="Faaliyet" wide>
            <select name="activity_id" defaultValue={sp.activity ?? ''} className="input">
              <option value="">— ITP'siz talep —</option>
              {itps.map((i: any) => (
                <optgroup key={i.id} label={`${i.number} · ${i.title} (${L.pj[i.project_id]?.job_no ?? ''})`}>
                  {acts.filter((a: any) => a.itp_id === i.id && (kind === 'WIR' ? ['WIR', 'SURV'].includes(a.form_type) : a.form_type === kind)).map((a: any) => <option key={a.id} value={a.id}>{Number(a.seq)} · {a.activity}{isHold(a) ? '  [H]' : ''}</option>)}
                </optgroup>))}
            </select>
          </Field>
          {sel && (
            <div className="sm:col-span-full rounded-xl border border-border p-3 text-[12px]">
              <p className="font-medium">Önceki bekleme noktaları</p>
              {prior.length ? <ul className="mt-1 space-y-1">{prior.map((a: any) => { const ok = (passed ?? []).filter((x: any) => x.activity_id === a.id && ['A', 'B'].includes(x.result)); return (
                <li key={a.id} className="flex items-center gap-2"><Point v="H" /><span className="flex-1">{Number(a.seq)} · {a.activity}</span><span className={ok.length ? 'text-ok' : 'text-danger'}>{ok.length ? `${ok.length} lokasyonda geçti` : 'henüz geçmedi'}</span></li>); })}</ul>
                : <p className="text-muted">Bu faaliyetten önce bekleme noktası yok.</p>}
            </div>)}
        </FormSection>
        <FormSection n={2} title="Ne, nerede" hint="Lokasyonu seçerseniz alt sistem (teslim birimi) otomatik bulunur; QR'dan gelen talepte zaten seçilidir.">
          <Field label="Başlık" hint="Boş bırakılırsa faaliyet adı + lokasyon kodu" wide><input name="title" className="input" placeholder={kind === 'MIR' ? 'Ø16–Ø25 B500C donatı · 42 t' : 'Kolon donatısı · A-K3'} /></Field>
          <Field label="Proje"><select name="project_id" defaultValue={sp.p ?? L.projects[0]?.id} className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
          <Field label="Lokasyon"><LocSelect locations={L.locations} projects={L.projects} value={sp.loc} /></Field>
          <Field label="Lokasyon (serbest)" hint="QR'ı olmayan yerler"><input name="location_text" className="input" placeholder="Aks 3-5 / B-D, kot +7.20" /></Field>
          <Field label="Disiplin"><select name="discipline" className="input"><option value="">ITP'den</option>{DISC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Firma (yapan / getiren)"><VendorSelect vendors={L.vendors} /></Field>
          <Field label="WPS (iş paketi)"><input name="wps_code" className="input" placeholder="03.01" /></Field>
          {kind === 'MIR' && (
            <>
              <Field label="Sipariş kalemi" wide>
                <select name="po_line_id" className="input"><option value="">—</option>{(po.data ?? []).map((l: any) => <option key={l.id} value={l.id}>{l.po?.number} · {Number(l.item_no)} · {l.description} ({Number(l.qty)} {l.unit})</option>)}</select>
              </Field>
              <Field label="Gelen miktar"><input name="qty" inputMode="decimal" className="input" /></Field>
              <Field label="Birim"><input name="unit" className="input" placeholder="TON" /></Field>
            </>)}
        </FormSection>
        <FormSection n={3} title="Kontrol ve çizim" hint="Uygulanan çizimin güncel revizyonunu seçin: yerine geçmiş ya da inceleme kodu C olan revizyonla talep gönderilemez (D-07).">
          <Field label="Kontrol listesi"><select name="checklist_id" className="input"><option value="">ITP'den / yok</option>{(cl.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></Field>
          <Field label="Çizim revizyonu (DCC)"><select name="dc_revision_id" className="input"><option value="">—</option>{(rv.data ?? []).map((r: any) => <option key={r.id} value={r.id}>{r.document?.number} rev {r.rev} · {r.document?.title}</option>)}</select></Field>
          <Field label="Açıklama" wide><textarea name="description" rows={3} className="input" placeholder="Kapsam, eleman numaraları, döküm hacmi, test paketi…" /></Field>
        </FormSection>
        <FormSection n={4} title="Zaman" hint={`Müşavire en az ${hrs} saat önce bildirilir (Ayarlar). Daha kısa süreli talep “kısa bildirim” olarak işaretlenir.`}>
          <Field label="Muayene günü"><DateField name="planned_date" defaultValue={minDate > today() ? minDate : addDays(today(), 1)} className="input" /></Field>
          <Field label="Saat"><input type="time" name="planned_time" defaultValue="09:00" className="input" /></Field>
          {dept.data && <Field label="Bekleme noktası aşımı talep et (yalnız Kalite)" hint="Gerekçe yazarsanız talep önce Kalite müdürünün onayına gider (iki kademe); onaylanınca müşavire bildirilir. Engel yoksa gerekçe yok sayılır." wide><input name="hold_override" className="input" placeholder="Örn. müşavirin yazılı onayı · yazı no" /></Field>}
        </FormSection>
        <FormBar note="Gönderilen talep müşavir / Kalite takvimine düşer.">
          <button name="go" value="draft" className="btn-ghost">Taslak kaydet</button>
          <button name="go" value="submit" className="btn-gold">Gönder</button>
        </FormBar>
      </form>
    </div>
  );
}
