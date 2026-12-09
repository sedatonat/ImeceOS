import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActive, displayName } from '@/lib/session';
import { DetailLayout, Pill, Props, Section, Stepper, Timeline, flowSteps } from '@/components/ui';
import { DECISION, INSP_STATUS, inspFlow, ITEM_KIND, KIND, PARTY, PUNCH_STATUS, QC, RESULT, discLabel, dt, itemFails, limits, today, type Answer, type CItem } from '@/lib/qaqc';
import { Cat, Flash, NotInstalled, Point, lookups } from '../../ui';
import { decideHold, markNoShow, moveInspection, ncrFromInspection, recordResult, reinspect, setWetRequired } from '../../actions';
import WetUpload from '../../WetUpload';

export const dynamic = 'force-dynamic';

/** Muayene kaydı: kontrol listesi (telefonda doldurulur), sonuç A/B/C, otomatik punch / NCR, yeniden muayene zinciri. */
export default async function Inspection({ params, searchParams: sp }: { params: { number: string }; searchParams: { ok?: string; err?: string; warn?: string } }) {
  const { supabase, profile } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const { data: i } = await supabase.from('qc_inspections').select('*').eq('number', params.number).maybeSingle();
  if (!i) notFound();
  const [{ data: party }, { data: mgr }, { data: sg }, { data: wetNeed }, { data: wetFile }] = await Promise.all([supabase.rpc('qc_party'), supabase.rpc('qc_is_manager'), supabase.from('qc_signoffs').select('*').eq('inspection_id', i.id).order('signed_at'),
    supabase.rpc('qc_wet_needed', { pj: i.project_id, k: i.kind, own: i.wet_sign_required }),
    i.wet_attachment_id ? supabase.from('attachments').select('id, file_name, created_at').eq('id', i.wet_attachment_id).maybeSingle() : Promise.resolve({ data: null as any })]);
  const [cl, act, itp, chain, pun, rev, pol, ncr] = await Promise.all([
    i.checklist_id ? supabase.from('qc_checklists').select('code, name, items, version').eq('id', i.checklist_id).single() : Promise.resolve({ data: null as any }),
    i.activity_id ? supabase.from('qc_itp_activities').select('*').eq('id', i.activity_id).single() : Promise.resolve({ data: null as any }),
    i.itp_id ? supabase.from('qc_itps').select('id, number, title, rev').eq('id', i.itp_id).single() : Promise.resolve({ data: null as any }),
    supabase.from('qc_inspections').select('id, number, attempt, result, status, planned_at, parent_id').or(`id.eq.${i.parent_id ?? i.id},parent_id.eq.${i.parent_id ?? i.id},parent_id.eq.${i.id}`).order('attempt'),
    supabase.from('qc_punch').select('id, number, title, category, status').eq('inspection_id', i.id),
    i.dc_revision_id ? supabase.from('dc_revisions').select('rev, state, review_code, document:document_id(id, number, title)').eq('id', i.dc_revision_id).single() : Promise.resolve({ data: null as any }),
    i.po_line_id ? supabase.from('po_lines_r').select('item_no, description, qty, unit, po:po_id(id, number)').eq('id', i.po_line_id).single() : Promise.resolve({ data: null as any }),
    i.ncr_id ? supabase.from('ncr').select('id, number, status, severity').eq('id', i.ncr_id).single() : Promise.resolve({ data: null as any }),
  ]);
  const items: CItem[] = cl.data?.items ?? [];
  const ans: Answer[] = i.answers ?? [];
  const signs = sg ?? [];
  const mine = signs.find((x: any) => x.party === party);
  const myRole = (i.required_parties ?? []).includes(party) ? 'H' : (i.witness_parties ?? []).includes(party) ? 'W' : null;
  const open = ['SUBMITTED', 'SCHEDULED'].includes(i.status) || (i.status === 'INSPECTED' && !i.result);
  const canFill = open && !mine && party === 'QC';                       // Kalite: kontrol listesi + kararı
  const canSign = open && !mine && party !== 'QC' && !!myRole;           // müşavir / işveren / 3. taraf: kendi kararı
  const parties = [...(i.required_parties ?? []).map((p: string) => [p, 'H']), ...(i.witness_parties ?? []).map((p: string) => [p, 'W'])] as [string, string][];
  const steps = i.status === 'CANCELLED' ? flowSteps(inspFlow(!!wetNeed), 'DRAFT', { bad: ['DRAFT'] }) : flowSteps(inspFlow(!!wetNeed), i.status, { bad: i.result === 'C' ? ['INSPECTED'] : [] });
  const late = ['SUBMITTED', 'SCHEDULED'].includes(i.status) && i.planned_at && i.planned_at.slice(0, 10) < today();

  return (
    <div className="min-w-0">
      <div className="antet bg-canvas border-b border-border px-4 py-4 sm:px-6 sm:py-5">
        <p className="kicker">QA / QC · {KIND[i.kind]?.l} · <Link href={`${QC}/inspections`} className="hover:text-ink">muayene talepleri</Link></p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="tracking-[-0.01em] text-[22px] font-semibold leading-tight"><span className="code me-2 !text-[18px]">{i.number}</span>{i.title}</h1>
          <Pill tone={INSP_STATUS[i.status]?.tone}>{INSP_STATUS[i.status]?.l}</Pill>
          {i.result && <Pill tone={RESULT[i.result].tone}>{RESULT[i.result].l}</Pill>}
          {i.attempt > 1 && <Pill tone="info">{i.attempt}. muayene</Pill>}
          {i.short_notice && <Pill tone="warn">Kısa bildirim</Pill>}
          {late && <Pill tone="danger">Tarihi geçti</Pill>}
        </div>
        <p className="mt-1 text-[12px] text-muted">{L.pj[i.project_id]?.job_no} · {L.loc[i.location_id] ? `${L.loc[i.location_id].code} · ${L.loc[i.location_id].name}` : i.location_text ?? 'lokasyon yok'} · {discLabel(i.discipline)} · planlanan {dt(i.planned_at)}</p>
        <div className="mt-4"><Stepper steps={steps} /></div>
      </div>
      <Flash sp={sp} />
      <DetailLayout
        main={<>
          {i.hold_override && <p className="rounded-lg border border-warn/60 bg-warn/10 px-3 py-2 text-[13px]">Önceki bekleme noktası geçilmeden gönderildi · gerekçe: {i.hold_override} · {L.who[i.hold_override_by] ?? ''}</p>}
          {act.data && (
            <Section title={`ITP faaliyeti · ${Number(act.data.seq)} · ${act.data.activity}`} sub={itp.data ? `${itp.data.number} rev ${itp.data.rev} · ${itp.data.title}` : ''} action={itp.data && <Link href={`${QC}/itp/${itp.data.id}`} className="text-[12px] text-gold">ITP →</Link>}>
              <div className="grid gap-3 text-[13px] sm:grid-cols-3">
                <div><p className="label">Kabul kriteri</p><p>{act.data.criteria ?? '—'}</p></div>
                <div><p className="label">Referans · yöntem</p><p>{[act.data.reference, act.data.method].filter(Boolean).join(' · ') || '—'}</p></div>
                <div><p className="label">Müdahale</p><div className="flex gap-1">{['p_contractor', 'p_qc', 'p_consultant', 'p_client', 'p_third'].map((k) => <Point key={k} v={act.data[k]} />)}</div><p className="mt-1 text-[11px] text-muted">Yüklenici · QC · müşavir · işveren · 3. taraf</p></div>
              </div>
            </Section>)}

          {i.status === 'HOLD_REQUEST' && (
            <Section title="Bekleme noktası aşım talebi" sub={`Talep eden ${L.who[i.hold_override_by] ?? '—'} · gerekçe: ${i.hold_override ?? ''}`}>
              {mgr ? (
                <form action={decideHold.bind(null, i.number)} className="flex flex-wrap items-end gap-2">
                  <label className="block min-w-[240px] flex-1"><span className="label">Not (ret gerekçesi)</span><input name="note" className="input" /></label>
                  <button name="decision" value="approve" className="btn-gold" disabled={i.hold_override_by === profile.id && profile.role !== 'admin'}>Aşımı onayla · müşavire gönder</button>
                  <button name="decision" value="reject" className="btn-danger">Reddet</button>
                </form>) : <p className="text-[13px] text-muted">Kalite müdürünün (QC ekip lideri) onayı bekleniyor. Onaylanınca talep müşavire bildirilir.</p>}
            </Section>)}

          <Section title="Dijital imzalar" sub="H: imzası zorunlu taraf · W: davet edilen tanık. Her taraf kendi kullanıcısıyla imzalar; herhangi bir C → ret, tüm H imzaları tamamlanınca en kötü kod sonuç olur." pad={false}>
            <ul className="divide-y divide-border/60">{parties.map(([p, k]) => { const x = signs.find((y: any) => y.party === p); return (
              <li key={p} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]">
                <Point v={k} /><span className="min-w-[150px] font-medium">{PARTY[p] ?? p}</span>
                {x ? <><Pill tone={DECISION[x.decision]?.tone}>{DECISION[x.decision]?.l}</Pill><span className="text-muted">{L.who[x.user_id] ?? ''} · {dt(x.signed_at)}</span>{x.comment && <span className="w-full ps-9 text-[12px]">{x.comment}</span>}
                  <span className="w-full truncate ps-9 font-mono text-[10px] text-muted/70" title="İmza özeti (sha256): kullanıcı, zaman, karar ve kontrol listesi cevaplarından üretilir">imza {x.sig_hash?.slice(0, 16)}…</span></>
                  : <><span className="text-muted">imza bekleniyor</span>
                    {k === 'W' && party === 'QC' && open && <form action={markNoShow.bind(null, i.number)} className="ms-auto"><input type="hidden" name="party" value={p} /><button className="text-[12px] text-muted hover:text-warn">Gelmedi olarak işle</button></form>}</>}
              </li>); })}</ul>
          </Section>

          {(wetNeed || i.wet_attachment_id || party === 'QC') && i.status !== 'CANCELLED' && (
            <Section title="Islak imzalı form" sub={wetNeed ? 'Bu kayıtta zorunlu: dijital sonuçtan sonra tarafların imzaladığı kâğıt form taranıp yüklenmeden kayıt kapanmaz.' : 'Bu kayıtta zorunlu değil; istenirse arşiv için yüklenebilir.'}>
              <div className="space-y-3 text-[13px]">
                {wetFile ? <p><a href={`/api/dosya/${wetFile.id}`} target="_blank" className="text-gold">{wetFile.file_name}</a> <span className="text-muted">· {L.who[i.wet_signed_by] ?? ''} · {dt(i.wet_signed_at)}</span></p>
                  : i.status === 'AWAIT_WET' ? <p className="text-warn">Dijital sonuç {i.result} verildi; ıslak imzalı form bekleniyor. <a href={`/api/qaqc/print/${i.number}`} target="_blank" className="text-gold">Formu yazdır →</a></p>
                  : wetNeed ? <p className="text-muted">Sonuçtan sonra yazdırılan form imzalanıp buraya yüklenir.</p> : null}
                {['QC', 'CONSULTANT', 'CLIENT', 'THIRD'].includes(party) && (i.result || i.status === 'AWAIT_WET') && <WetUpload kind="INSP" id={i.id} label={wetFile ? 'Yeni tarama yükle' : undefined} />}
                {party === 'QC' && (
                  <form action={setWetRequired} className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3"><input type="hidden" name="kind" value="INSP" /><input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={`${QC}/inspections/${i.number}`} />
                    <span className="text-[12px] text-muted">Kalite:</span>
                    <select name="value" defaultValue={i.wet_sign_required === null ? '' : i.wet_sign_required ? '1' : '0'} className="input !w-auto !py-1.5 text-[12px]">
                      <option value="">Proje ayarı</option><option value="1">Bu kayıtta zorunlu</option><option value="0">Bu kayıtta zorunlu değil</option></select>
                    <button className="btn-ghost !py-1.5 text-[12px]">Uygula</button></form>)}
              </div>
            </Section>)}

          {canSign && (
            <form action={recordResult.bind(null, i.number)}>
              <Section title={`${PARTY[party] ?? party} kararı`} sub="Kontrol listesi cevaplarını aşağıda görebilirsiniz. Kararınız kullanıcı adınız ve zaman damgasıyla imza olarak kaydedilir.">
                <div className="space-y-3">
                  <div className="seg w-full">{[['A', 'A · Onay'], ['B', 'B · Notlu onay'], ['C', 'C · Ret']].map(([v, l]) => (
                    <label key={v} className="flex flex-1 cursor-pointer justify-center"><input type="radio" name="result" value={v} required className="peer sr-only" /><span className="w-full rounded-md px-2 py-2 text-center text-[13px] text-muted peer-checked:bg-surface-2 peer-checked:font-semibold peer-checked:text-ink">{l}</span></label>))}</div>
                  <label className="block"><span className="label">Yorum</span><textarea name="result_note" rows={2} className="input" placeholder="B ve C için zorunlu kabul edilir: ne düzeltilecek?" /></label>
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="open_ncr" className="h-4 w-4" /> C ise uygunsuzluk raporu (NCR) açılsın</label>
                  <button className="btn-gold">İmzala</button>
                </div>
              </Section>
            </form>)}
          {open && !mine && !myRole && party !== 'QC' && <p className="text-[12px] text-muted">Bu muayenede tarafınız ({PARTY[party] ?? party}) imzacı değil; yalnız izleyebilirsiniz.</p>}

          {canFill ? (
            <form action={recordResult.bind(null, i.number)} className="space-y-4">
              <Section title={cl.data ? `Kontrol listesi · ${cl.data.code} v${cl.data.version}` : 'Sonuç'} sub={cl.data?.name ?? 'Bu talebe kontrol listesi bağlı değil; yalnız sonuç girilir.'} pad={false}>
                {items.length > 0 && (
                  <ol className="divide-y divide-border/60">{items.map((it, k) => {
                    const a = ans.find((x) => x.i === k);
                    return (
                      <li key={k} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_260px]">
                        <div className="text-[14px]"><span className="me-2 text-muted">{k + 1}.</span>{it.t}{it.crit && <span className="ms-2 pill border-danger/50 text-danger">kritik</span>}
                          <span className="block text-[11px] text-muted">{ITEM_KIND[it.k]}{it.k === 'number' ? ` · ${limits(it)}` : ''}</span></div>
                        <div className="space-y-1">
                          {it.k === 'check' ? (
                            <div className="seg w-full">{[['ok', 'Uygun'], ['nok', 'Değil'], ['na', 'Yok']].map(([v, l]) => (
                              <label key={v} className="flex flex-1 cursor-pointer justify-center"><input type="radio" name={`a_${k}`} value={v} defaultChecked={(a?.v ?? 'ok') === v} className="peer sr-only" /><span className="w-full rounded-md px-2 py-1.5 text-center text-[13px] text-muted peer-checked:bg-surface-2 peer-checked:font-semibold peer-checked:text-ink">{l}</span></label>))}</div>
                          ) : it.k === 'number' ? <input name={`a_${k}`} defaultValue={a?.v ?? ''} inputMode="decimal" placeholder={limits(it)} className="input" />
                            : <input name={`a_${k}`} defaultValue={a?.v ?? ''} className="input" placeholder={it.k === 'photo' ? 'Fotoğraf no / açıklama' : ''} />}
                          <input name={`n_${k}`} defaultValue={a?.note ?? ''} placeholder="Not (uygun değilse ne gördünüz?)" className="input !py-1.5 text-[12px]" />
                        </div>
                      </li>);
                  })}</ol>)}
                <div className="grid gap-3 border-t border-border/70 p-4 sm:grid-cols-2">
                  <label className="block sm:col-span-2"><span className="label">Kalite kararı (imza)</span>
                    <div className="seg w-full">{[['', 'Listeden hesapla'], ['A', 'A · Onay'], ['B', 'B · Notlu'], ['C', 'C · Ret']].map(([v, l]) => (
                      <label key={v} className="flex flex-1 cursor-pointer justify-center"><input type="radio" name="result" value={v} defaultChecked={v === ''} className="peer sr-only" /><span className="w-full rounded-md px-2 py-1.5 text-center text-[13px] text-muted peer-checked:bg-surface-2 peer-checked:font-semibold peer-checked:text-ink">{l}</span></label>))}</div></label>
                  <label className="block sm:col-span-2"><span className="label">Sonuç notu / müşavir yorumu</span><textarea name="result_note" rows={2} className="input" /></label>
                  <label className="block"><span className="label">Muayene eden (QC)</span><input name="inspector_name" defaultValue={displayName(profile)} className="input" /></label>
                  <p className="self-end text-[11px] text-muted">Müşavir ve işveren kendi kullanıcılarıyla imzalar; bildirim otomatik gider.</p>
                  <div className="space-y-1.5 text-[13px] sm:col-span-2">
                    <label className="flex items-center gap-2"><input type="checkbox" name="auto_punch" defaultChecked className="h-4 w-4" /> Uygun olmayan maddeleri punch olarak aç (firmaya atanır)</label>
                    <label className="flex items-center gap-2"><input type="checkbox" name="open_ncr" defaultChecked={items.some((x) => x.crit)} className="h-4 w-4" /> Sonuç C kesinleşirse NCR aç</label>
                    <label className="flex items-center gap-2 text-muted"><input type="checkbox" name="accept_critical" className="h-4 w-4" /> Kritik madde uygun olmasa da kabul (gerekçeyi nota yazın)</label>
                  </div>
                </div>
              </Section>
              <div className="flex justify-end"><button className="btn-gold">Kaydet ve QC olarak imzala</button></div>
            </form>
          ) : (
            <Section title={cl.data ? `Kontrol listesi · ${cl.data.code}` : 'Sonuç'} sub={i.result ? `${i.items_failed}/${i.items_total} madde uygun değil · ${i.inspector_name ?? ''}${i.consultant_name ? ' · müşavir ' + i.consultant_name : ''} · ${dt(i.inspected_at)}` : `${i.items_failed}/${i.items_total} madde uygun değil · Kalite cevapları`} pad={false}>
              {items.length > 0 && <ol className="divide-y divide-border/60">{items.map((it, k) => {
                const a = ans.find((x) => x.i === k); const bad = itemFails(it, a);
                return <li key={k} className="flex items-start gap-3 px-4 py-2 text-[13px]"><span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${bad ? 'bg-danger' : bad === false ? 'bg-ok' : 'bg-muted'}`} />
                  <span className="flex-1">{it.t}{a?.note && <span className="block text-[12px] text-muted">{a.note}</span>}</span>
                  <span className={`shrink-0 ${bad ? 'text-danger' : 'text-muted'}`}>{a?.v === 'ok' ? 'Uygun' : a?.v === 'nok' ? 'Değil' : a?.v === 'na' ? '—' : `${a?.v ?? ''} ${it.u ?? ''}`}</span></li>;
              })}</ol>}
              {i.result_note && <p className="border-t border-border/70 px-4 py-3 text-[13px]">{i.result_note}</p>}
            </Section>)}

          {i.result === 'C' && i.status === 'INSPECTED' && (
            <Section title="Yeniden muayene" sub="Düzeltme tamamlandığında aynı faaliyet ve lokasyon için yeni talep açılır; bu kayıt kapanır.">
              <form action={reinspect.bind(null, i.number)} className="grid gap-3 sm:grid-cols-[1fr_140px_110px_auto] sm:items-end">
                <label className="block"><span className="label">Ne düzeltildi?</span><input name="description" className="input" /></label>
                <label className="block"><span className="label">Gün</span><DateField name="planned_date" defaultValue={today()} className="input" /></label>
                <label className="block"><span className="label">Saat</span><input type="time" name="planned_time" defaultValue="14:00" className="input" /></label>
                <button className="btn-gold">Yeniden muayene iste</button>
              </form>
            </Section>)}

          {(pun.data ?? []).length > 0 && (
            <Section title="Bu muayeneden açılan punch" pad={false}>
              <ul className="divide-y divide-border/60">{(pun.data ?? []).map((p: any) => (
                <li key={p.id}><Link href={`${QC}/punch?id=${p.number}`} className="flex items-center gap-3 px-4 py-2 text-[13px] hover:text-gold"><Cat c={p.category} /><span className="code">{p.number}</span><span className="flex-1 truncate">{p.title}</span><Pill tone={PUNCH_STATUS[p.status]?.tone}>{PUNCH_STATUS[p.status]?.l}</Pill></Link></li>))}</ul>
            </Section>)}
        </>}
        rail={<>
          <div className="card space-y-2 p-4">
            {i.status === 'DRAFT' && <form action={moveInspection.bind(null, i.number)} className="space-y-2"><input type="hidden" name="to" value="SUBMITTED" /><button className="btn-gold w-full">Gönder</button></form>}
            {i.status === 'DRAFT' && party === 'QC' && i.activity_id && (
              <form action={moveInspection.bind(null, i.number)} className="space-y-1"><input type="hidden" name="to" value="HOLD_REQUEST" />
                <input name="hold_override" placeholder="Bekleme noktası aşım gerekçesi" className="input !py-1.5 text-[12px]" />
                <button className="w-full py-1 text-[12px] text-warn">Aşım talep et (Kalite müdürü onaylar)</button></form>)}
            {i.status === 'SUBMITTED' && (
              <form action={moveInspection.bind(null, i.number)} className="space-y-2"><input type="hidden" name="to" value="SCHEDULED" />
                <div className="grid grid-cols-2 gap-2"><DateField name="planned_date" defaultValue={i.planned_at?.slice(0, 10)} className="input" /><input type="time" name="planned_time" defaultValue="09:00" className="input" /></div>
                <button className="btn-ghost w-full">Müşavirle planlandı</button></form>)}
            <p className="text-[11px] text-muted">Tarafınız: <b>{PARTY[party] ?? party}</b>{myRole ? ` · ${myRole === 'H' ? 'imzası zorunlu' : 'tanık'}` : ''}</p>
            {!i.ncr_id && i.result && i.result !== 'A' && <form action={ncrFromInspection.bind(null, i.number)}><button className="btn-ghost w-full">NCR aç</button></form>}
            {['DRAFT', 'SUBMITTED', 'SCHEDULED'].includes(i.status) && <form action={moveInspection.bind(null, i.number)}><input type="hidden" name="to" value="CANCELLED" /><button className="w-full py-1 text-[12px] text-muted hover:text-danger">Talebi iptal et</button></form>}
            <a href={`/api/qaqc/print/${i.number}`} target="_blank" className="block text-center text-[12px] text-gold">Yazdır (imza formu)</a>
          </div>
          <Props title="Özellikler" rows={[
            ['Tür', KIND[i.kind]?.l], ['Proje', L.pj[i.project_id]?.job_no], ['Alt sistem', L.sys[i.system_id]?.code], ['Firma', L.vn[i.vendor_id]],
            ['WPS', i.wps_code], ['Maliyet kodu', i.cost_code], ['Talep eden', L.who[i.requested_by]], ['Gönderildi', dt(i.submitted_at)],
            ['Çizim', rev.data ? <Link href={`/app/dcc/documents/${rev.data.document?.id}`} className="text-gold">{rev.data.document?.number} rev {rev.data.rev}</Link> : null],
            ['Sipariş', pol.data ? <Link href={`/app/siparisler/${pol.data.po?.id}`} className="text-gold">{pol.data.po?.number} · {Number(pol.data.item_no)}</Link> : null],
            ['Miktar', i.qty ? `${Number(i.qty)} ${i.unit ?? ''}` : null],
            ['NCR', ncr.data ? <Link href={`/app/saha/ncr/${ncr.data.id}`} className="text-danger">{ncr.data.number}</Link> : null],
          ]} />
          {(chain.data ?? []).length > 1 && (
            <div className="card p-4"><p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Muayene zinciri</p>
              <Timeline items={(chain.data ?? []).map((c: any) => ({ when: dt(c.planned_at), who: `${c.attempt}. muayene`, text: <Link href={`${QC}/inspections/${c.number}`} className={c.number === i.number ? 'font-semibold' : 'hover:text-gold'}>{c.number} · {c.result ? RESULT[c.result].l : INSP_STATUS[c.status]?.l}</Link>, tone: c.result === 'C' ? 'danger' : c.result ? 'ok' : 'gold' }))} />
            </div>)}
          {i.description && <div className="card p-4 text-[13px]"><p className="label">Açıklama</p><p className="whitespace-pre-wrap">{i.description}</p></div>}
        </>}
      />
    </div>
  );
}
