import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Section, StatusPill, StatusTabs } from '@/components/ui';
import { requireAdmin } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { erasePrivacyRequest, handlePrivacyRequest, saveRetention } from './actions';

const KIND: Record<string, string> = { access: 'Erişim', rectify: 'Düzeltme', erase: 'Silme / anonimleştirme' };
const ST: Record<string, string> = { open: 'Alındı', in_progress: 'İnceleniyor', done: 'Sonuçlandı', rejected: 'Reddedildi' };
const FIELD: Record<string, string> = { birth_date: 'doğum tarihi', address: 'adres', emergency_contact: 'yakını' };

/** KVKK: ilgili kişi başvuruları, kişisel veri okuma kaydı, onay kayıtları, saklama süreleri. */
export default async function Kvkk({ searchParams }: { searchParams: { bolum?: string } }) {
  const { supabase } = await requireAdmin();
  const bolum = searchParams.bolum ?? 'talepler';
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const [{ data: reqs }, { data: log }, { data: consents }, { data: rules }, { data: emps }] = await Promise.all([
    supabase.from('core_privacy_requests').select('*').order('created_at', { ascending: false }).limit(300),
    supabase.from('core_pii_access_log').select('*').order('at', { ascending: false }).limit(300),
    supabase.from('core_consents').select('*').order('accepted_at', { ascending: false }).limit(500),
    supabase.from('core_retention_rules').select('*').order('label'),
    supabase.from('hr_employees').select('id, first_name, last_name'),
  ]);
  const ids = Array.from(new Set([...(reqs ?? []).map((r) => r.user_id), ...(log ?? []).map((l) => l.actor), ...(consents ?? []).map((c) => c.user_id)]));
  const { data: ppl } = ids.length ? await supabase.from('profiles').select('id, first_name, last_name, email').in('id', ids) : { data: [] as any[] };
  const person = (id: string) => { const p = (ppl ?? []).find((x) => x.id === id); return p ? [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email : '—'; };
  const subject = (id: string) => { const e = (emps ?? []).find((x) => x.id === id); return e ? `${e.first_name} ${e.last_name}` : 'Personel kartı'; };
  const open = (reqs ?? []).filter((r) => r.status === 'open' || r.status === 'in_progress');
  const late = open.filter((r) => r.due_on < today).length;

  return (
    <div>
      <PageHead title="KVKK" kicker="Admin · kişisel verilerin korunması">
        <Link href="/privacy" className="btn-ghost">Aydınlatma metni</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={bolum} href={(k) => `/admin/data-protection?bolum=${k}`} tabs={[
          { k: 'talepler', l: 'Başvurular', n: open.length, tone: late ? 'danger' : 'warn' },
          { k: 'okuma', l: 'Okuma kaydı', n: (log ?? []).length },
          { k: 'onaylar', l: 'Onay kayıtları', n: (consents ?? []).length },
          { k: 'saklama', l: 'Saklama süreleri' },
        ]} />

        {bolum === 'talepler' && (
          <Section title="İlgili kişi başvuruları" sub="KVKK md. 13: en geç 30 gün içinde yanıt. Son tarihi geçen kırmızıdır." pad={false}>
            <ul className="divide-y divide-border">{(reqs ?? []).map((r) => {
              const active = r.status === 'open' || r.status === 'in_progress';
              return (
                <li key={r.id} className="px-4 py-3 text-[13px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{person(r.user_id)}</span><Pill tone="muted" dot={false}>{KIND[r.kind]}</Pill><StatusPill s={r.status} label={ST[r.status]} />
                    <span className={`ms-auto num ${active && r.due_on < today ? 'font-semibold text-danger' : 'text-muted'}`}>Son tarih {fmtDate(r.due_on)}</span>
                  </div>
                  {r.detail && <p className="mt-1 text-muted">{r.detail}</p>}
                  {r.answer && !active && <p className="mt-1 rounded-lg bg-surface-2 px-2 py-1">{r.answer}</p>}
                  {active && (
                    <form action={handlePrivacyRequest} className="mt-2 flex flex-wrap gap-2">
                      <input type="hidden" name="id" value={r.id} />
                      <input name="answer" defaultValue={r.answer ?? ''} placeholder="Yanıt / yapılan (reddederken zorunlu)" className="input min-w-0 flex-1" />
                      {r.status === 'open' && <button name="status" value="in_progress" className="btn-ghost">İncelemeye al</button>}
                      <button name="status" value="done" className="btn-gold">Sonuçlandı</button>
                      <button name="status" value="rejected" className="btn-danger">Reddet</button>
                    </form>)}
                  {active && r.kind === 'erase' && (
                    <form action={erasePrivacyRequest} className="mt-2"><input type="hidden" name="id" value={r.id} />
                      <button className="btn-danger !py-1 text-[12px]">Personel kartını anonimleştir ve sonuçlandır</button>
                      <span className="ms-2 text-[11px] text-muted">Geri alınamaz. Ad, iş e-postası, telefon, not ve kişisel bilgiler silinir; sicil ve işlem kayıtları adsız kalır.</span>
                    </form>)}
                </li>); })}</ul>
            {!(reqs ?? []).length && <Empty compact title="Başvuru yok" text="Kullanıcılar başvuruyu Gizlilik sayfasından yapar." />}
          </Section>)}

        {bolum === 'okuma' && (
          <Section title="Kişisel veri okuma kaydı" sub="Personel kartının kapalı bölümünü (doğum tarihi, adres, yakını) kim, ne zaman açtı. Kişi kendi kaydını da görür; kayıt silinemez." pad={false}>
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>Zaman</th><th>Açan</th><th>Kimin bilgisi</th><th>Alanlar</th></tr></thead>
              <tbody>{(log ?? []).map((l) => (
                <tr key={l.id}><td className="whitespace-nowrap text-muted">{fmtDateTime(l.at)}</td><td>{person(l.actor)}</td><td>{subject(l.subject_id)}</td><td className="text-muted">{(l.fields ?? []).map((f: string) => FIELD[f] ?? f).join(', ')}</td></tr>))}</tbody>
            </table></div>
            {!(log ?? []).length && <Empty compact title="Okuma kaydı yok" />}
          </Section>)}

        {bolum === 'onaylar' && (
          <Section title="Aydınlatma ve kullanım onayları" sub="Kayıt formundaki iki onay ve sonradan Gizlilik sayfasında verilen onaylar. IP adresi tutulmaz." pad={false}>
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>Zaman</th><th>Kişi</th><th>Metin</th><th>Sürüm</th></tr></thead>
              <tbody>{(consents ?? []).map((c) => (
                <tr key={c.id}><td className="whitespace-nowrap text-muted">{fmtDateTime(c.accepted_at)}</td><td>{person(c.user_id)}</td><td>{c.kind === 'terms' ? 'Kullanım koşulu' : 'Aydınlatma metni'}</td><td className="code">{c.version}</td></tr>))}</tbody>
            </table></div>
            {!(consents ?? []).length && <Empty compact title="Onay kaydı yok" />}
          </Section>)}

        {bolum === 'saklama' && (
          <Section title="Saklama süreleri" sub="Örnek değerlerdir; hukuk birimi onaylamalıdır. Süre dolan kayıt silinir ya da anonimleştirilir." pad={false}>
            <ul className="divide-y divide-border">{(rules ?? []).map((r) => (
              <li key={r.id} className="px-4 py-3 text-[13px]">
                <form action={saveRetention} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={r.id} />
                  <span className="min-w-[200px] flex-1 font-medium">{r.label}<span className="block text-[11px] font-normal text-muted">{r.starts} itibaren</span></span>
                  <input name="keep_years" defaultValue={r.keep_years} inputMode="numeric" className="input !w-20 text-end" aria-label="Yıl" /><span>yıl</span>
                  <input name="basis" defaultValue={r.basis ?? ''} className="input min-w-0 flex-1" aria-label="Dayanak" />
                  <button className="btn-ghost">Kaydet</button>
                </form>
              </li>))}</ul>
            {!(rules ?? []).length && <Empty compact title="Saklama kuralı yok" />}
          </Section>)}
      </div>
    </div>
  );
}
