import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Props, Section, SidePanel, StatusPill, StatusTabs, Timeline } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtNum } from '@/lib/format';
import { PROVIDERS } from '@/lib/edoc/providers';
import { WITHHOLDING_CODES } from '@/lib/edoc/sources';
import { answerInbox, cancelDoc, deleteDraft, draftFromBilling, draftFromShipment, draftManual, processNow, refreshDoc, saveSettings, sendDoc } from './actions';

const ST: Record<string, string> = { draft: 'Taslak', queued: 'Kuyrukta', sent: 'Gönderildi', accepted: 'Kabul', rejected: 'Red', cancelled: 'İptal' };
const KIND: Record<string, string> = { efatura: 'e-Fatura', earsiv: 'e-Arşiv', eirsaliye: 'e-İrsaliye' };
const IN_ST: Record<string, string> = { received: 'Yanıt bekliyor', accepted: 'Kabul edildi', rejected: 'Reddedildi' };
const TABS = [['giden', 'Giden belgeler'], ['gelen', 'Gelen kutusu'], ['ayar', 'Ayarlar']] as const;

type SP = { sekme?: string; durum?: string; q?: string; id?: string; yeni?: string };

/** Alıcı alanları: VKN/TCKN, unvan, vergi dairesi, adres. TCKN'de ad soyad. */
function Receiver({ name }: { name?: string }) {
  return (
    <>
      <Field label="Alıcı VKN / TCKN" required><input name="c_id" required inputMode="numeric" className="input" /></Field>
      <Field label="Alıcı unvanı" required={false}><input name="c_name" defaultValue={name} className="input" /></Field>
      <Field label="Vergi dairesi"><input name="c_tax_office" className="input" /></Field>
      <Field label="İl"><input name="c_city" className="input" /></Field>
      <Field label="İlçe"><input name="c_district" className="input" /></Field>
      <Field label="Adres"><input name="c_street" className="input" /></Field>
      <Field label="Ad (TCKN ise)"><input name="c_first_name" className="input" /></Field>
      <Field label="Soyad (TCKN ise)"><input name="c_family_name" className="input" /></Field>
    </>
  );
}

export default async function Edoc({ searchParams }: { searchParams: SP }) {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const sekme = searchParams.sekme ?? 'giden';
  const [canView, canPrepare, canSend, canAnswer, canSettings] = await Promise.all(
    ['edoc.documents.view', 'edoc.documents.prepare', 'edoc.documents.send', 'edoc.inbox.answer', 'edoc.settings.manage'].map(has));

  if (!canView && !canSettings) {
    return (
      <div>
        <PageHead title="E-belge" kicker="e-Fatura · e-Arşiv · e-İrsaliye" />
        <div className="p-6"><Empty title="E-belgeleri görme yetkiniz yok" text="Kuruluş yöneticisi ya da finans onayı profili gerekir." /></div>
      </div>
    );
  }

  const [{ data: docs }, { data: inbox }, { data: settings }, { data: outbox }] = await Promise.all([
    supabase.from('edoc_documents').select('id, kind, scenario, type_code, status, number, ettn, issue_date, currency, receiver_vkn, receiver_name, payable_amount, source_type, answer_note, created_at').order('created_at', { ascending: false }).limit(500),
    supabase.from('edoc_inbox').select('id, kind, scenario, number, ettn, sender_vkn, sender_name, issue_date, currency, payable_amount, status, answer_note').order('issue_date', { ascending: false }).limit(300),
    supabase.from('edoc_settings').select('*').eq('org_id', org).maybeSingle(),
    supabase.from('edoc_outbox').select('document_id, op, state, attempts, last_error, next_at').in('state', ['pending', 'working', 'dead']).limit(500),
  ]);
  const durum = searchParams.durum ?? 'hepsi';
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (docs ?? []).filter((d) => (durum === 'hepsi' || d.status === durum) && (!q || `${d.number ?? ''} ${d.receiver_name} ${d.receiver_vkn}`.toLocaleLowerCase('tr-TR').includes(q)));
  const count = (s: string) => (docs ?? []).filter((d) => d.status === s).length;
  const pending = (id: string) => (outbox ?? []).find((o) => o.document_id === id);
  const sel = searchParams.id ? (docs ?? []).find((d) => d.id === searchParams.id) : undefined;
  const [{ data: events }, { data: billings }, { data: shipments }] = await Promise.all([
    sel ? supabase.from('edoc_events').select('kind, detail, created_at').eq('document_id', sel.id).order('created_at') : Promise.resolve({ data: [] as any[] }),
    searchParams.yeni === 'hakedis' ? supabase.from('fin_client_billings').select('id, period_no, period_end, status, fin_prime_contracts(number, title, client_name, vat_wh_enabled)').in('status', ['certified', 'paid']).order('period_end', { ascending: false }).limit(100) : Promise.resolve({ data: [] as any[] }),
    searchParams.yeni === 'sevkiyat' ? supabase.from('shipments').select('id, scn, description').order('created_at', { ascending: false }).limit(100) : Promise.resolve({ data: [] as any[] }),
  ]);
  const href = (p: Partial<SP>) => `/app/edoc?${new URLSearchParams(Object.entries({ sekme, durum: searchParams.durum, q: searchParams.q, ...p }).filter(([, v]) => v) as [string, string][])}`;
  const testBand = !settings || settings.provider === 'mock' || settings.test_mode;

  return (
    <div>
      <PageHead title="E-belge" kicker="e-Fatura · e-Arşiv · e-İrsaliye · UBL-TR 1.2">
        {canPrepare && <Link href={href({ yeni: 'hakedis' })} scroll={false} className="btn-gold">Hakedişten fatura</Link>}
        {canPrepare && <Link href={href({ yeni: 'elle' })} scroll={false} className="btn-ghost">Elle fatura</Link>}
        {canPrepare && <Link href={href({ yeni: 'sevkiyat' })} scroll={false} className="btn-ghost">İrsaliye</Link>}
      </PageHead>
      {testBand && <p className="border-b border-warn px-4 py-1.5 text-[12px] text-warn">Deneme modu: belgeler GİB&apos;e gitmez. Gerçek gönderim için Ayarlar sekmesinde entegratör seçilmeli (src/lib/edoc/providers/README.md).</p>}
      <div className="space-y-4 p-4 sm:p-6">
        <nav className="flex gap-1 border-b border-border text-[13px]" aria-label="E-belge sekmeleri">
          {TABS.map(([k, l]) => <Link key={k} href={`/app/edoc?sekme=${k}`} className={`-mb-px border-b-2 px-3 py-2 ${sekme === k ? 'border-gold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
        </nav>

        {sekme === 'giden' && (
          <>
            <StatusTabs cur={durum} href={(k) => href({ durum: k })} tabs={[
              { k: 'hepsi', l: 'Hepsi' }, { k: 'draft', l: 'Taslak', n: count('draft') }, { k: 'queued', l: 'Kuyrukta', n: count('queued'), tone: 'warn' },
              { k: 'sent', l: 'Gönderildi', n: count('sent'), tone: 'info' }, { k: 'accepted', l: 'Kabul', tone: 'ok' }, { k: 'rejected', l: 'Red', n: count('rejected'), tone: 'danger' }, { k: 'cancelled', l: 'İptal' }]} />
            <div className="flex flex-wrap items-center gap-2">
              <form className="flex gap-2"><input type="hidden" name="sekme" value="giden" /><input name="q" defaultValue={searchParams.q} placeholder="Numara, alıcı, VKN ara" className="input max-w-xs" /><button className="btn-ghost">Ara</button></form>
              <form action={processNow} className="ml-auto"><button className="btn-ghost text-[12px]">Kuyruğu şimdi işle</button></form>
            </div>
            <div className="card overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Numara</th><th>Tür</th><th>Alıcı</th><th>Tarih</th><th className="num">Ödenecek</th><th>Durum</th><th /></tr></thead>
                <tbody>{list.map((d) => {
                  const o = pending(d.id);
                  return (
                    <tr key={d.id}>
                      <td className="code"><Link href={href({ id: d.id })} scroll={false} className="text-gold hover:underline">{d.number ?? 'numarasız taslak'}</Link></td>
                      <td>{KIND[d.kind]}{d.kind === 'efatura' ? ` · ${d.scenario === 'TICARI' ? 'Ticari' : 'Temel'}` : ''}{d.type_code !== 'SATIS' && d.type_code !== 'SEVK' ? ` · ${d.type_code}` : ''}</td>
                      <td>{d.receiver_name}<span className="block text-[11px] text-muted">{d.receiver_vkn}</span></td>
                      <td>{fmtDate(d.issue_date)}</td>
                      <td className="num">{d.payable_amount != null ? `${fmtNum(d.payable_amount)} ${d.currency}` : '—'}</td>
                      <td><StatusPill s={d.status} label={ST[d.status]} />{o?.state === 'dead' && <span className="block text-[11px] text-danger">Gönderilemedi: {o.last_error}</span>}{o && o.state !== 'dead' && o.attempts > 0 && <span className="block text-[11px] text-warn">{o.attempts}. deneme · {o.last_error}</span>}</td>
                      <td>
                        <div className="flex justify-end gap-2">
                          {d.status === 'draft' && canSend && <form action={sendDoc}><input type="hidden" name="id" value={d.id} /><button className="btn-gold !py-1 text-[12px]">Gönder</button></form>}
                          {d.status === 'queued' && canSend && o?.state === 'dead' && <form action={sendDoc}><input type="hidden" name="id" value={d.id} /><button className="btn-ghost !py-1 text-[12px]">Yeniden dene</button></form>}
                          {['queued', 'sent'].includes(d.status) && <form action={refreshDoc}><input type="hidden" name="id" value={d.id} /><button className="btn-ghost !py-1 text-[12px]">Durumu yenile</button></form>}
                          {d.number && <a href={`/app/edoc/xml/${d.id}`} className="btn-ghost !py-1 text-[12px]">XML</a>}
                        </div>
                      </td>
                    </tr>);
                })}</tbody>
              </table>
              {!list.length && <Empty compact title="E-belge yok" text={canPrepare ? 'Onaylı bir hakedişten ya da elle fatura taslağı açın.' : undefined} />}
            </div>
          </>
        )}

        {sekme === 'gelen' && (
          <Section title="Gelen e-faturalar" sub="Ticari faturaya 8 gün içinde kabul ya da red yanıtı verilir; temel faturaya yanıt verilmez." pad={false}
            action={<form action={processNow}><button className="btn-ghost text-[12px]">Gelen kutusunu yenile</button></form>}>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Numara</th><th>Gönderen</th><th>Tarih</th><th>Senaryo</th><th className="num">Tutar</th><th>Durum</th><th /></tr></thead>
                <tbody>{(inbox ?? []).map((i) => (
                  <tr key={i.id}>
                    <td className="code">{i.number}</td>
                    <td>{i.sender_name}<span className="block text-[11px] text-muted">{i.sender_vkn}</span></td>
                    <td>{fmtDate(i.issue_date)}</td>
                    <td>{i.scenario === 'TICARI' ? 'Ticari' : 'Temel'}</td>
                    <td className="num">{fmtNum(i.payable_amount)} {i.currency}</td>
                    <td><StatusPill s={i.status === 'received' ? 'pending' : i.status} label={IN_ST[i.status]} />{i.answer_note && <span className="block text-[11px] text-muted">{i.answer_note}</span>}</td>
                    <td>
                      <div className="flex justify-end gap-2">
                        {canAnswer && i.status === 'received' && i.scenario === 'TICARI' && (
                          <form action={answerInbox} className="flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={i.id} />
                            <input name="note" placeholder="Red gerekçesi" className="input !py-1 text-[12px]" />
                            <button name="accept" value="1" className="btn-ghost !py-1 text-[12px]">Kabul</button>
                            <button name="accept" value="0" className="btn-danger !py-1 text-[12px]">Red</button></form>)}
                        <a href={`/app/edoc/xml/${i.id}?gelen=1`} className="btn-ghost !py-1 text-[12px]">XML</a>
                      </div>
                    </td>
                  </tr>))}</tbody>
              </table>
              {!inbox?.length && <Empty compact title="Gelen belge yok" text="Ayarlar kaydedildikten sonra gelen kutusu her 10 dakikada bir çekilir." />}
            </div>
          </Section>
        )}

        {sekme === 'ayar' && (
          <Section title="Sağlayıcı ve firma bilgisi" sub="Anahtar ve parola burada tutulmaz: yalnız sunucudaki ortam değişkenlerinin ön eki yazılır.">
            <form action={saveSettings} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Sağlayıcı"><select name="provider" defaultValue={settings?.provider ?? 'mock'} className="input" disabled={!canSettings}>{PROVIDERS.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}</select></Field>
              <Field label="Ortam değişkeni ön eki" hint="ör. EDOC_FIRMA → EDOC_FIRMA_USERNAME, _PASSWORD, _URL, _ORG_ID"><input name="env_prefix" defaultValue={settings?.env_prefix ?? ''} placeholder="EDOC_FIRMA" className="input" disabled={!canSettings} /></Field>
              <Field label="Test modu"><label className="flex items-center gap-2 py-2 text-[13px]"><input type="checkbox" name="test_mode" defaultChecked={settings?.test_mode ?? true} disabled={!canSettings} /> Entegratörün test ortamını kullan</label></Field>
              <Field label="Firma VKN" required><input name="sender_vkn" defaultValue={settings?.sender_vkn ?? ''} inputMode="numeric" className="input" disabled={!canSettings} /></Field>
              <Field label="Firma unvanı" required><input name="sender_name" defaultValue={settings?.sender_name ?? ''} className="input" disabled={!canSettings} /></Field>
              <Field label="Vergi dairesi" required><input name="tax_office" defaultValue={settings?.tax_office ?? ''} className="input" disabled={!canSettings} /></Field>
              <Field label="Adres"><input name="street" defaultValue={settings?.street ?? ''} className="input" disabled={!canSettings} /></Field>
              <Field label="İlçe"><input name="district" defaultValue={settings?.district ?? ''} className="input" disabled={!canSettings} /></Field>
              <Field label="İl"><input name="city" defaultValue={settings?.city ?? ''} className="input" disabled={!canSettings} /></Field>
              <Field label="e-Fatura seri ön eki" hint="3 harf/rakam"><input name="invoice_prefix" defaultValue={settings?.invoice_prefix ?? 'IME'} maxLength={3} className="input" disabled={!canSettings} /></Field>
              <Field label="e-Arşiv seri ön eki"><input name="archive_prefix" defaultValue={settings?.archive_prefix ?? 'IMA'} maxLength={3} className="input" disabled={!canSettings} /></Field>
              <Field label="e-İrsaliye seri ön eki"><input name="despatch_prefix" defaultValue={settings?.despatch_prefix ?? 'IMI'} maxLength={3} className="input" disabled={!canSettings} /></Field>
              <Field label="Sorumlu kişi" hint="Mevzuat değişikliğini izleyen kişi"><input name="responsible" defaultValue={settings?.responsible ?? ''} className="input" disabled={!canSettings} /></Field>
              {canSettings && <button className="btn-gold sm:col-span-2 lg:col-span-3">Kaydet</button>}
            </form>
          </Section>
        )}
      </div>

      {sel && (
        <SidePanel title={sel.number ?? 'Taslak e-belge'} sub={`${KIND[sel.kind]} · ${ST[sel.status]}`} close={href({})}>
          <Props rows={[
            ['ETTN', <span key="e" className="code">{sel.ettn}</span>], ['Alıcı', `${sel.receiver_name} (${sel.receiver_vkn})`], ['Tarih', fmtDate(sel.issue_date)],
            ['Senaryo / tip', `${sel.kind === 'earsiv' ? 'EARSIVFATURA' : sel.kind === 'eirsaliye' ? 'TEMELIRSALIYE' : sel.scenario + 'FATURA'} · ${sel.type_code}`],
            ['Ödenecek', sel.payable_amount != null ? `${fmtNum(sel.payable_amount)} ${sel.currency}` : 'Gönderimde hesaplanır'],
            ['Kaynak', sel.source_type === 'client_billing' ? 'İşveren hakedişi' : sel.source_type === 'shipment' ? 'Sevkiyat' : sel.source_type === 'sales_invoice' ? 'Satış faturası' : 'Elle'],
            ['Sağlayıcı notu', sel.answer_note ?? '—'],
          ]} />
          <p className="mt-4 text-[14px] font-semibold">Hareketler</p>
          <Timeline items={(events ?? []).map((e: any) => ({ when: fmtDateTime(e.created_at), text: `${e.kind}${e.detail ? ': ' + e.detail : ''}`, tone: e.kind === 'error' ? 'danger' : undefined }))} />
          <div className="mt-4 flex flex-wrap gap-2">
            {sel.status === 'draft' && canPrepare && !sel.number && <form action={deleteDraft}><input type="hidden" name="id" value={sel.id} /><button className="btn-danger">Taslağı sil</button></form>}
            {['sent', 'accepted'].includes(sel.status) && canSend && (
              <form action={cancelDoc} className="flex flex-wrap gap-2"><input type="hidden" name="id" value={sel.id} />
                <input name="reason" required placeholder="İptal / itiraz gerekçesi" className="input" />
                <button className="btn-danger">İptal et</button></form>)}
          </div>
        </SidePanel>
      )}

      {searchParams.yeni === 'hakedis' && (
        <SidePanel title="Hakedişten e-fatura taslağı" sub="İşverence onaylanmış hakediş · alıcı e-fatura kullanıcısı değilse e-arşiv kesilir" close={href({})}>
          <form action={draftFromBilling} className="grid gap-3 sm:grid-cols-2">
            <Field label="Hakediş" wide required><select name="billing_id" required className="input">{(billings ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.fin_prime_contracts?.number} · {b.period_no}. hakediş · {fmtDate(b.period_end)} · {b.fin_prime_contracts?.client_name ?? ''}</option>)}</select></Field>
            <Receiver name={(billings ?? [])[0]?.fin_prime_contracts?.client_name ?? ''} />
            <Field label="Senaryo"><select name="scenario" className="input" defaultValue="TICARI"><option value="TICARI">Ticari (alıcı kabul/red verir)</option><option value="TEMEL">Temel</option></select></Field>
            <Field label="KDV tevkifatı"><select name="wh_code" className="input" defaultValue=""><option value="">Sözleşmedeki ayara göre</option>{WITHHOLDING_CODES.map((w) => <option key={w.code} value={w.code}>{w.code} · {w.label}</option>)}</select></Field>
            <Field label="Kur (döviz sözleşmede)" hint="TCMB döviz alış"><input name="fx_rate" inputMode="decimal" className="input" /></Field>
            {!billings?.length && <p className="text-[13px] text-muted sm:col-span-2">Onaylanmış hakediş yok.</p>}
            <button className="btn-gold sm:col-span-2" disabled={!billings?.length}>Taslak aç</button>
          </form>
        </SidePanel>
      )}

      {searchParams.yeni === 'elle' && (
        <SidePanel title="Elle fatura taslağı" sub="Tek satırlı satış faturası" close={href({})}>
          <form action={draftManual} className="grid gap-3 sm:grid-cols-2">
            <Receiver />
            <Field label="Mal / hizmet" wide required><input name="item" required className="input" /></Field>
            <Field label="Miktar"><input name="qty" defaultValue="1" inputMode="decimal" className="input" /></Field>
            <Field label="Birim"><select name="unit" className="input"><option value="C62">Adet</option><option value="MTR">Metre</option><option value="MTK">m²</option><option value="MTQ">m³</option><option value="KGM">kg</option><option value="TNE">Ton</option><option value="HUR">Saat</option><option value="DAY">Gün</option></select></Field>
            <Field label="Birim fiyat" required><input name="price" required inputMode="decimal" className="input" /></Field>
            <Field label="Para birimi"><select name="currency" className="input"><option>TRY</option><option>USD</option><option>EUR</option></select></Field>
            <Field label="Kur (dövizde)"><input name="fx_rate" inputMode="decimal" className="input" /></Field>
            <Field label="KDV %"><select name="vat" className="input" defaultValue="20"><option>20</option><option>10</option><option>1</option><option>0</option></select></Field>
            <Field label="İstisna kodu (KDV 0)"><input name="exemption" placeholder="ör. 301" className="input" /></Field>
            <Field label="İstisna açıklaması"><input name="exemption_reason" className="input" /></Field>
            <Field label="Tevkifat kodu"><select name="wh_code" className="input" defaultValue=""><option value="">Yok</option>{WITHHOLDING_CODES.map((w) => <option key={w.code} value={w.code}>{w.code} · {w.label}</option>)}</select></Field>
            <Field label="Tevkifat oranı %" hint="4/10 → 40"><input name="wh_rate" defaultValue="40" inputMode="numeric" className="input" /></Field>
            <Field label="Senaryo"><select name="scenario" className="input"><option value="TEMEL">Temel</option><option value="TICARI">Ticari</option></select></Field>
            <Field label="Not" wide><input name="note" className="input" /></Field>
            <button className="btn-gold sm:col-span-2">Taslak aç</button>
          </form>
        </SidePanel>
      )}

      {searchParams.yeni === 'sevkiyat' && (
        <SidePanel title="Sevkiyattan e-irsaliye taslağı" close={href({})}>
          <form action={draftFromShipment} className="grid gap-3 sm:grid-cols-2">
            <Field label="Sevkiyat" wide required><select name="shipment_id" required className="input">{(shipments ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.scn ?? '—'} · {s.description}</option>)}</select></Field>
            <Receiver />
            <Field label="Araç plakası" required><input name="plate" required placeholder="34ABC123" className="input" /></Field>
            <Field label="Şoför TCKN"><input name="driver_tckn" inputMode="numeric" className="input" /></Field>
            <Field label="Şoför adı"><input name="driver_first" className="input" /></Field>
            <Field label="Şoför soyadı"><input name="driver_last" className="input" /></Field>
            <button className="btn-gold sm:col-span-2" disabled={!shipments?.length}>Taslak aç</button>
          </form>
        </SidePanel>
      )}
    </div>
  );
}
