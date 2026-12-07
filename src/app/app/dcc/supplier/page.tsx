import Link from 'next/link';
import { redirect } from 'next/navigation';
import { dccPage, curProject } from '@/lib/dcc-server';
import { fmtDate } from '@/lib/format';
import { DCC_BASE, SD_ST, SD_PKG, today } from '@/lib/dcc';
import { DHead, Tag, Btn, Ok } from '../kit';

/** Tedarikçi doküman paketleri (Aconex Supplier Documents › Active Packages): paket başına ilerleme özeti. */
export default async function Packages({ searchParams: sp }: { searchParams: { status?: string; ok?: string } }) {
  const { supabase: s, org } = await dccPage();
  if (!org.is_home) redirect(`${DCC_BASE}/supplier/items`);
  const p = curProject();
  const status = sp.status === 'draft' || sp.status === 'closed' || sp.status === 'all' ? sp.status : 'active';
  let q: any = s.from('dc_sd_packages').select('id, number, description, status, supplier_days, review_days, created_at, activated_at, project_id, projects(job_no), supplier:dc_orgs!dc_sd_packages_supplied_by_fkey(code, name), po(number), vdr_items(id, submission_status, required_date)').eq('owner_org', org.id).order('number');
  if (status !== 'all') q = q.eq('status', status);
  if (p) q = q.eq('project_id', p);
  const [{ data: pk }, { count: loose }] = await Promise.all([q, s.from('vdr_items').select('id', { count: 'exact', head: true }).is('package_id', null)]);
  const t = today();
  return (
    <div>
      <DHead title="Tedarikçi dokümanları · Paketler" sub={`${org.name} · tedarikçiden istenen dokümanlar paket paket izlenir: Başlamadı → Sunum bekleniyor → Sunuldu → Tamamlandı`} right={<><Btn href={`${DCC_BASE}/supplier/items`}>Tüm kalemler</Btn><Btn href={`${DCC_BASE}/supplier/new`} gold>Yeni paket</Btn></>} />
      {sp.ok && <Ok>Kaydedildi.</Ok>}
      <div className="space-y-3 p-4 sm:p-6">
        <nav className="flex gap-1 border-b border-border">{[['active', 'Aktif'], ['draft', 'Taslak'], ['closed', 'Kapalı'], ['all', 'Tümü']].map(([k, l]) => <Link key={k} href={`?status=${k}`} className={`border-b-2 px-4 py-2 text-[14px] ${k === status ? 'border-gold font-semibold' : 'border-transparent text-muted'}`}>{l}</Link>)}</nav>
        <div className="card overflow-x-auto">
          <table className="tbl min-w-[1000px]">
            <thead><tr><th>Paket no</th><th>Açıklama</th><th>Tedarikçi</th><th>Sipariş</th><th>Durum</th><th className="w-[260px]">İlerleme</th><th>Geciken</th><th>Süre (tedarikçi / inceleme)</th></tr></thead>
            <tbody>{(pk ?? []).map((k: any) => {
              const it = (k.vdr_items ?? []) as any[];
              const n = (st: string) => it.filter((x) => x.submission_status === st).length;
              const late = it.filter((x) => x.submission_status === 'submission_required' && x.required_date && x.required_date < t).length;
              return (
                <tr key={k.id}>
                  <td className="whitespace-nowrap"><Link href={`${DCC_BASE}/supplier/${k.id}`} className="font-semibold text-gold">{k.number}</Link><div className="text-[11px] text-muted">{k.projects?.job_no}</div></td>
                  <td className="max-w-[260px] text-[13px]">{k.description}</td>
                  <td className="text-[13px]">{k.supplier?.name}</td>
                  <td className="text-[13px]">{k.po?.number ?? '—'}</td>
                  <td><Tag tone={SD_PKG[k.status]?.tone}>{SD_PKG[k.status]?.label}</Tag></td>
                  <td>
                    <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2">{Object.entries(SD_ST).map(([st, v]) => n(st) ? <div key={st} className={v.bar} style={{ width: `${(n(st) / Math.max(1, it.length)) * 100}%` }} title={`${v.label}: ${n(st)}`} /> : null)}</div>
                    <p className="mt-1 text-[11px] text-muted">{it.length} doküman · {n('completed')} tamam · {n('submitted')} incelemede · {n('submission_required')} bekleniyor</p>
                  </td>
                  <td className={late ? 'font-semibold text-danger' : 'text-muted'}>{late || '—'}</td>
                  <td className="text-[13px]">{k.supplier_days} g / {k.review_days} g</td>
                </tr>
              );
            })}</tbody>
          </table>
          {!(pk ?? []).length && <p className="py-10 text-center text-sm text-muted">Bu durumda paket yok. <Link href={`${DCC_BASE}/supplier/new`} className="text-gold">Yeni paket oluşturun</Link>.</p>}
        </div>
        {(loose ?? 0) > 0 && <p className="text-[12px] text-muted">Pakete bağlı olmayan {loose} eski VDRL kalemi var: paket oluştururken “Sipariş no” girip “Siparişin VDRL kalemlerini ekle” ile pakete alın.</p>}
        <p className="text-[12px] text-muted">Akış: paketi oluşturun → etkinleştirin → istenen dokümanları ekleyin → “İste” ile tedarikçiye talep gider → tedarikçi “Görevlerim”den sunar → siz iş akışıyla incelersiniz → red sonucu tedarikçiden yeniden sunum ister, diğer sonuçlar kalemi tamamlar.</p>
      </div>
    </div>
  );
}
