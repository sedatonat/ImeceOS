import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Pill } from '@/components/ui';
import { DISC, ITP_STATUS, POINT, QC, discLabel, pct } from '@/lib/qaqc';
import { Chips, Empty, F, Flash, Head, NotInstalled, VendorSelect, lookups } from '../ui';
import { createItp } from '../actions';

export const dynamic = 'force-dynamic';

/** ITP kayıt defteri ve şablon kütüphanesi (Aconex Test Plans: şablon → proje planı → faaliyet × lokasyon). */
export default async function Itps({ searchParams: sp }: { searchParams: { tab?: string; ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const tab = sp.tab === 'tpl' ? 'tpl' : 'project';
  const [it, ac, st, dept] = await Promise.all([
    supabase.from('qc_itps').select('*').order('number'),
    supabase.from('qc_itp_activities').select('id, itp_id, p_qc, p_consultant, p_client, p_third'),
    supabase.from('qc_activity_status').select('activity_id, result'),
    supabase.rpc('qc_is_dept'),
  ]);
  const itps = (it.data ?? []).filter((x: any) => (tab === 'tpl' ? x.is_template : !x.is_template));
  const tpls = (it.data ?? []).filter((x: any) => x.is_template);
  const acts = ac.data ?? [], stat = st.data ?? [];
  const holds = (id: string) => acts.filter((a: any) => a.itp_id === id && ['p_qc', 'p_consultant', 'p_client', 'p_third'].some((k) => a[k] === 'H')).length;
  return (
    <div className="min-w-0">
      <Head kicker="muayene ve test planları" title="ITP"
        sub="ITP (Inspection & Test Plan) bir iş türünün hangi aşamada, hangi kritere göre, kim tarafından kontrol edileceğini tanımlar. Her faaliyette taraf başına müdahale kodu: H bekleme (onaysız devam yok), W tanıklık, R kayıt incelemesi, S gözetim, P yapar. Proje ITP'si şablondan kopyalanır, DCC'de müşavire gönderilir; onaylanmadan muayene talebi açılamaz.">
        <Link href={`${QC}/checklists`} className="btn-ghost">Kontrol listeleri</Link>
      </Head>
      <Flash sp={sp} />
      <div className="space-y-4 p-4 sm:p-6">
        <Chips items={[['project', 'Proje ITP\'leri', (it.data ?? []).filter((x: any) => !x.is_template).length], ['tpl', 'Şablon kütüphanesi', tpls.length]]} cur={tab} href={(k) => `${QC}/itp${k === 'tpl' ? '?tab=tpl' : ''}`} />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-2">
            {itps.length ? itps.map((x: any) => {
              const a = acts.filter((y: any) => y.itp_id === x.id), done = stat.filter((s: any) => a.some((y: any) => y.id === s.activity_id) && ['A', 'B'].includes(s.result)).length;
              return (
                <Link key={x.id} href={`${QC}/itp/${x.id}`} className="card flex flex-wrap items-center gap-3 p-4 transition hover:border-layer/60">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2"><span className="code">{x.number}</span><span className="text-muted text-[12px]">rev {x.rev}</span><Pill tone={ITP_STATUS[x.status]?.tone}>{ITP_STATUS[x.status]?.l}</Pill></p>
                    <p className="mt-1 truncate text-[15px] font-medium">{x.title}</p>
                    <p className="text-[12px] text-muted">{discLabel(x.discipline)}{x.work_type ? ` · ${x.work_type}` : ''}{x.project_id ? ` · ${L.pj[x.project_id]?.job_no}` : ''}{x.vendor_id ? ` · ${L.vn[x.vendor_id]}` : ''}{x.wps_code ? ` · WPS ${x.wps_code}` : ''}</p>
                  </div>
                  <div className="flex items-center gap-4 text-[12px] text-muted">
                    <span><b className="text-ink">{a.length}</b> faaliyet</span>
                    <span className="flex items-center gap-1"><span className={`inline-flex h-5 w-5 items-center justify-center rounded border text-[10px] font-bold ${POINT.H.c}`}>H</span>{holds(x.id)}</span>
                    {!x.is_template && <span><b className="text-ink">{done}</b> faaliyet×lokasyon geçti</span>}
                  </div>
                </Link>);
            }) : <Empty t={tab === 'tpl' ? 'Şablon yok' : 'Proje ITP\'si yok'} text="Sağdaki formdan şablondan ya da boş ITP oluşturun." />}
          </div>
          <aside className="space-y-4">
            <form action={createItp} className="card space-y-3 p-4">
              <p className="font-semibold">{tab === 'tpl' ? 'Yeni şablon' : 'Yeni proje ITP\'si'}</p>
              {tab === 'tpl' && <input type="hidden" name="is_template" value="1" />}
              <F l="Şablondan kopyala"><select name="template_id" className="input"><option value="">— boş başla —</option>{tpls.map((t: any) => <option key={t.id} value={t.id}>{t.number} · {t.title}</option>)}</select></F>
              <F l="Başlık"><input name="title" className="input" placeholder="Boşsa şablon adı" /></F>
              {tab !== 'tpl' && <>
                <F l="Proje"><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></F>
                <F l="Taşeron"><VendorSelect vendors={L.vendors} types={['subcontractor', 'supplier']} /></F>
                <F l="WPS (iş paketi)"><input name="wps_code" className="input" placeholder="03.01" /></F>
              </>}
              <div className="grid grid-cols-2 gap-2">
                <F l="Disiplin"><select name="discipline" className="input"><option value="">—</option>{DISC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
                <F l="İş türü"><input name="work_type" className="input" /></F>
              </div>
              <button className="btn-gold w-full">Oluştur</button>
              {tab === 'tpl' && !dept.data && <p className="text-[11px] text-muted">Şablonları yalnız Kalite ekibi ekler.</p>}
            </form>
            <div className="card p-4 text-[12px]">
              <p className="mb-2 font-semibold">Müdahale kodları</p>
              <ul className="space-y-1.5">{Object.entries(POINT).filter(([k]) => k !== '-').map(([k, p]) => <li key={k} className="flex items-center gap-2"><span className={`inline-flex h-6 w-6 items-center justify-center rounded-md border text-[11px] font-bold ${p.c}`}>{p.l}</span><span className="text-muted">{p.desc}</span></li>)}</ul>
              <p className="mt-3 text-muted">Onaylı ITP oranı: %{pct((it.data ?? []).filter((x: any) => !x.is_template && x.status.startsWith('APPROVED')).length, (it.data ?? []).filter((x: any) => !x.is_template).length) ?? '—'}</p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
