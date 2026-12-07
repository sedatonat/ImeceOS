import { requireActive } from '@/lib/session';
import { Pill, Section } from '@/components/ui';
import { INVITE_STATUS, ORG_KIND, PARTY, QC, dt } from '@/lib/qaqc';
import { Chips, Empty, F, Flash, Head, NotInstalled } from '../ui';
import { cancelInvite, inviteBulk, resendInvite } from '../actions';

export const dynamic = 'force-dynamic';

const TABS: [string, string][] = [['PENDING', 'Kayıt bekleniyor'], ['ACCEPTED', 'Hesap açıldı'], ['OTHER', 'İptal / atlandı'], ['all', 'Tümü']];

/** Dış kullanıcı daveti (Q-22): müşavir, işveren, taşeron, tedarikçi, resmi kurum. Tek tek ya da toplu (liste yapıştır / CSV).
 *  Admin daveti ön onaydır (hesap hemen açılır); Kalite ekibinin davetinde hesap admin onayından sonra açılır, firmaya ve projelere o zaman bağlanır. */
export default async function Invites({ searchParams: sp }: { searchParams: { s?: string; batch?: string; ok?: string; err?: string; warn?: string } }) {
  const { supabase, profile } = await requireActive();
  const { data: can, error } = await supabase.rpc('user_invite_can');
  if (error) return <NotInstalled />;
  if (!can) return (
    <div className="min-w-0"><Head kicker="davetler" title="Dış kullanıcı davetleri" />
      <p className="p-6 text-[13px] text-muted">Davet yalnız admin ve Kalite ekibi tarafından gönderilir.</p></div>);
  const admin = profile.role === 'admin';
  const [{ data: orgs }, { data: pjs }, { data: inv }] = await Promise.all([
    supabase.from('dc_orgs').select('id, code, name, kind, is_home').eq('is_active', true).order('name'),
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('user_invites').select('*, org:org_id(name, kind)').order('invited_at', { ascending: false }).limit(500),
  ]);
  const rows = (inv ?? []) as any[];
  const pj = Object.fromEntries((pjs ?? []).map((p: any) => [p.id, p.job_no]));
  const tab = sp.batch ? 'batch' : sp.s ?? 'PENDING';
  const list = rows.filter((r) => tab === 'batch' ? r.batch_id === sp.batch : tab === 'all' ? true : tab === 'OTHER' ? ['CANCELLED', 'SKIPPED'].includes(r.status) : r.status === tab);
  const mail = !!process.env.SUPABASE_SERVICE_ROLE_KEY || !!process.env.RESEND_API_KEY;
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  const expired = (r: any) => r.status === 'PENDING' && r.expires_at < new Date().toISOString();

  return (
    <div className="min-w-0">
      <Head kicker="davetler" title="Dış kullanıcı davetleri" sub="Müşavir, işveren, taşeron, tedarikçi ve resmi kurum kullanıcıları sisteme kendi hesaplarıyla girer; muayene imzası, ITP kararı ve teslim imzası onların adına atılır. Kişinin QA/QC tarafı bağlandığı firmanın türünden gelir (müşavir firması → müşavir)." />
      <Flash sp={sp} />
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,440px)_1fr]">
        <Section title="Davet gönder" sub="Tek kişi ya da liste. Excel'den sütunları kopyalayıp yapıştırabilirsiniz.">
          <form action={inviteBulk} className="space-y-3">
            <F l="Firma">
              <select name="org_id" className="input" defaultValue="">
                <option value="">Firma seçin…</option>
                {(orgs ?? []).filter((o: any) => admin || !o.is_home).map((o: any) => <option key={o.id} value={o.id}>{o.name} · {ORG_KIND[o.kind]?.l ?? o.kind} → {PARTY[ORG_KIND[o.kind]?.party] ?? ''}</option>)}
                <option value="new">+ Yeni firma…</option>
              </select>
            </F>
            <details className="rounded-lg border border-border/70 p-3"><summary className="cursor-pointer text-[13px]">Firma listede yoksa</summary>
              <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_150px]">
                <F l="Firma adı"><input name="new_org_name" className="input" placeholder="Örn. ABC Müşavirlik" /></F>
                <F l="Tür"><select name="new_org_kind" className="input">{Object.entries(ORG_KIND).filter(([k]) => k !== 'home').map(([k, x]) => <option key={k} value={k}>{x.l}</option>)}</select></F>
                <F l="Kısa kod (numaralarda)"><input name="new_org_code" className="input" placeholder="otomatik" maxLength={6} /></F>
              </div>
              <p className="mt-1 text-[11px] text-muted">Firma DCC firmaları arasına eklenir; yazışma ve doküman kodlarında da kullanılır.</p>
            </details>
            <div><p className="label">Projeler</p>
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-border/70 p-2">{(pjs ?? []).map((p: any) => <label key={p.id} className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="project" value={p.id} className="h-4 w-4" />{p.job_no} · {p.name}</label>)}</div>
              <p className="mt-1 text-[11px] text-muted">Firma bu projelere bağlanır (DCC proje firmaları); bildirimler bu projelerden gelir.</p></div>
            <F l="Kişiler · her satıra bir kişi"><textarea name="list" rows={7} className="input font-mono text-[12px]" placeholder={'ayse.kaya@abcmusavirlik.com; Ayşe Kaya; Kontrol mühendisi\nmehmet@abcmusavirlik.com; Mehmet Demir; Proje müdürü'} /></F>
            <F l="ya da CSV / metin dosyası"><input type="file" name="file" accept=".csv,.txt,text/csv,text/plain" className="input !py-1.5 text-[12px]" /></F>
            <p className="text-[11px] text-muted">Sütunlar: e-posta · ad soyad · ünvan (sekme, noktalı virgül ya da virgülle). Başlık satırı ve boş satırlar atlanır; tek seferde en çok 300 kişi.</p>
            <F l="Davet notu (e-postaya eklenir)"><input name="note" className="input" placeholder="Örn. A Blok muayene imzaları için" /></F>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="send" defaultChecked={mail} disabled={!mail} className="h-4 w-4" />Davet e-postası gönder</label>
            {!mail && <p className="text-[11px] text-warn">E-posta servisi tanımlı değil (SUPABASE_SERVICE_ROLE_KEY ya da RESEND_API_KEY). Davet yine kaydedilir; kişiye şu adresi iletin: <b>{site}</b> — aynı e-postayla kayıt olunca {admin ? 'hesap onay beklemeden açılır' : 'hesap admin onayından sonra açılır'}.</p>}
            <button className="btn-gold w-full">Davet et</button>
          </form>
        </Section>

        <Section title={tab === 'batch' ? 'Bu toplu davetin satırları' : 'Davetler'} pad={false}
          action={<Chips items={TABS.map(([k, l]) => [k, l, k === 'all' ? rows.length : rows.filter((r) => (k === 'OTHER' ? ['CANCELLED', 'SKIPPED'].includes(r.status) : r.status === k)).length])} cur={tab} href={(k) => `${QC}/invites?s=${k}`} />}>
          {!list.length ? <div className="p-4"><Empty t="Davet yok" text="Soldaki formdan tek kişi ya da liste davet edin." /></div> : (
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>Kişi</th><th>Firma · taraf</th><th>Projeler</th><th>Durum</th><th>Davet</th><th /></tr></thead>
              <tbody>{list.map((r) => (
                <tr key={r.id}>
                  <td><p className="font-medium">{[r.first_name, r.last_name].filter(Boolean).join(' ') || '—'}</p><p className="text-[12px] text-muted">{r.email}{r.title ? ` · ${r.title}` : ''}</p></td>
                  <td className="text-[13px]">{r.org?.name}<p className="text-[11px] text-muted">{PARTY[ORG_KIND[r.org?.kind]?.party] ?? ''}</p></td>
                  <td className="text-[12px] text-muted">{(r.project_ids ?? []).map((x: string) => pj[x]).filter(Boolean).join(', ') || '—'}</td>
                  <td><Pill tone={expired(r) ? 'danger' : INVITE_STATUS[r.status]?.tone}>{expired(r) ? 'Süresi doldu' : INVITE_STATUS[r.status]?.l}</Pill>
                    {r.result_note && <p className="mt-0.5 text-[11px] text-muted">{r.result_note}</p>}
                    {r.accepted_at && <p className="mt-0.5 text-[11px] text-muted">{dt(r.accepted_at)}</p>}</td>
                  <td className="text-[12px] text-muted">{dt(r.invited_at)}<br />{r.mailed_at ? 'e-posta gitti' : 'e-posta yok'}</td>
                  <td className="whitespace-nowrap text-end">{r.status === 'PENDING' && <>
                    <form action={resendInvite.bind(null, r.id)} className="inline"><button className="text-[12px] text-gold">Yeniden gönder</button></form>
                    <form action={cancelInvite.bind(null, r.id)} className="ms-3 inline"><button className="text-[12px] text-muted hover:text-danger">İptal</button></form></>}</td>
                </tr>))}</tbody>
            </table></div>)}
        </Section>
      </div>
    </div>
  );
}
