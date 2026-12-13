import Link from 'next/link';
import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import {
  AlertTriangle, Boxes, Building2, CheckCircle2, ClipboardCheck, Clock, FilePlus2, FileQuestion, Footprints, HardHat, KeyRound, Layers, Map as MapIcon,
  NotebookPen, PackageCheck, PackagePlus, QrCode, Radar, Scale, SearchCheck, ShieldAlert, Shapes, Ship, Smartphone, Thermometer, Truck, ArrowLeftRight, Gauge, ShoppingCart, Users,
} from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { requireActive, displayName } from '@/lib/session';
import { appByKey } from '@/lib/apps';
import { REGS } from '@/lib/registers';
import { alertCenter } from '@/lib/alerts';
import { shellCounts } from '@/lib/counts';
import { ActionRow, Empty, More, QuickAction, Section, Stat, StatGrid, StatusPill, type Tone } from '@/components/ui';
import { STATUS, ago } from '@/lib/format';

/**
 * Modül ana sayfası (UX Kurulu Tur 44 · U-05, U-10):
 * 1) Sizi bekleyenler (modülün uyarıları, tıklanınca süzülmüş liste)
 * 2) Göstergeler (ikonlu kart, açık/toplam halkası)
 * 3) Hızlı işlemler (en sık açılan kayıtlar)
 * Menü kısa yolları kaldırıldı: aynı bağlantılar zaten kenar çubuğunda.
 */
const DONE = /^(closed|void|cancelled|returned|delivered|reconciled|archived|demob|paid|signed|ok|internal_done|poured|unloaded|weighed|published|embedded)$/;
const ALERTS: Record<string, string[]> = {
  procurement: ['onay-mr', 'onay-po', 'alicisiz', 'rfqsuz', 'rfq-suresi', 'vdr', 'teslim-alinmamis'],
  logistics: ['kapi-bekleme'],
  wms: ['transfer', 'mrr', 'skt', 'minimum', 'uosd'],
  gorev: ['koord-gecik', 'koord-durgun', 'rutin-dun', 'aksiyon'], hse: [], qaqc: ['ncr'], saha: ['kira'],
};
const REG_ICON: Record<string, any> = {
  ncr: ShieldAlert, ir: SearchCheck, isg: HardHat, izin: KeyRound, yuruyus: Footprints, teslim: PackageCheck, ders: NotebookPen, arac: Truck, beton: Truck, tup: ClipboardCheck,
  atik: Layers, hurda: Scale, iklim: Thermometer, taseron: ArrowLeftRight, kira: Clock, puantaj: Users, ekipman: Gauge, talimat: NotebookPen, aksiyon: CheckCircle2,
};
const QUICK: Record<string, { href: string; icon: any; label: string; sub?: string; tone?: Tone }[]> = {
  procurement: [
    { href: '/app/requisitions/new', icon: FilePlus2, label: 'Yeni MR', sub: 'WPS ve maliyet koduyla talep' },
    { href: '/app/requisitions?f_status=approved', icon: FileQuestion, label: 'RFQ açılacak MR’lar', sub: 'Onaylı, teklife çıkmamış', tone: 'info' },
    { href: '/app/orders/new', icon: PackagePlus, label: 'Yeni PO', sub: 'Ödülden ya da doğrudan' },
    { href: '/app/expediting', icon: Radar, label: 'Takip (expediting)', sub: 'ROS riski olan kalemler', tone: 'warn' },
  ],
  logistics: [
    { href: '/app/tracking', icon: MapIcon, label: 'Araç takibi', sub: 'Canlı harita · duvar ekranı' },
    { href: '/app/shipments', icon: Truck, label: 'Sevkiyatlar', sub: 'Ticari kayıt, PO bağlantısı', tone: 'info' },
    { href: '/app/shipments/voyages', icon: Ship, label: 'Seferler', sub: 'Fiziksel taşıma' },
    { href: '/app/tracking/driver', icon: Smartphone, label: 'Şoför uygulaması', sub: 'Telefonda konum ve bildirim', tone: 'muted' },
  ],
  wms: [
    { href: '/app/warehouse/new?tur=receipt', icon: PackageCheck, label: 'Mal kabul', sub: 'PO kalemine karşı giriş' },
    { href: '/app/warehouse/new?tur=withdrawal', icon: Boxes, label: 'Malzeme çıkışı', sub: 'Sahaya / iş emrine', tone: 'info' },
    { href: '/app/warehouse/transfer', icon: ArrowLeftRight, label: 'Transfer', sub: '4 adımlı sihirbaz' },
    { href: '/app/warehouse/3d', icon: Shapes, label: '3D ambar', sub: 'Harita, yürüme, tasarımcı', tone: 'muted' },
  ],
  hse: [
    { href: '/app/site/isg?yeni=1', icon: AlertTriangle, label: 'Olay bildir', sub: 'Ramak kala, ilk yardım, kaza', tone: 'danger' },
    { href: '/app/site/permits?yeni=1', icon: KeyRound, label: 'Çalışma izni aç', sub: 'Sıcak iş, yüksekte çalışma…', tone: 'warn' },
    { href: '/app/site/yuruyus?yeni=1', icon: Footprints, label: 'Saha yürüyüşü', sub: 'Bulgu ve termin' },
  ],
  qaqc: [
    { href: '/app/site/ncr/scan', icon: QrCode, label: 'QR okut · NCR aç', sub: 'Mahalden doğrudan kayıt', tone: 'danger' },
    { href: '/app/site/ir?yeni=1', icon: SearchCheck, label: 'Muayene talebi (IR)', sub: 'ITP bekleme noktası' },
    { href: '/app/site/ncr/locations', icon: Building2, label: 'Kat planları', sub: 'Lokasyonlar ve QR', tone: 'muted' },
  ],
  saha: [
    { href: '/app/site/daily', icon: NotebookPen, label: 'Günlük rapor', sub: 'Hava, ekip, imalat' },
    { href: '/app/site/puantaj?yeni=1', icon: Users, label: 'Puantaj gir', sub: 'Adam-saat', tone: 'info' },
    { href: '/app/site/kira?yeni=1', icon: Clock, label: 'Kiralama', sub: 'İskele, konteyner', tone: 'muted' },
  ],
};

export default async function ModHome({ params }: { params: { app: string } }) {
  if (params.app === 'qaqc') redirect('/app/qaqc'); // Kurul 47: QA/QC'nin kendi ana sayfası var
  const app = appByKey(params.app);
  if (!app) notFound();
  if (app.key === 'gorev') redirect(app.home);
  if (app.key !== params.app) redirect(app.home);
  const { supabase, profile } = await requireActive();
  const regs = app.groups({}).flatMap((g) => g.items).map((it) => it.href.match(/^\/app\/saha\/([a-z]+)$/)?.[1]).map((k) => REGS.find((r) => r.key === k)).filter(Boolean) as typeof REGS;
  const tiles = await Promise.all(regs.map(async (r) => {
    const { count: total } = await supabase.from(r.table).select('id', { count: 'exact', head: true });
    let open: number | null = null;
    if (r.status) { const done = r.status.flow.map(([k]) => k).filter((k) => DONE.test(k)); const { count } = done.length ? await supabase.from(r.table).select('id', { count: 'exact', head: true }).not(r.status.key, 'in', `(${done.join(',')})`) : { count: total }; open = count ?? 0; }
    return { r, total: total ?? 0, open };
  }));
  const counts = app.key === 'procurement' ? await shellCounts(supabase, profile.role === 'admin') : null;

  // Modüle özgü üst göstergeler
  type K = { l: string; v: string; s?: string; tone?: Tone; icon?: any; href?: string; ring?: number };
  let extra: K[] = [];
  if (app.key === 'hse') {
    const y = new Date().getFullYear() + '-01-01';
    const [{ data: ev }, { data: pm }, { data: wk }] = await Promise.all([
      supabase.from('hse_events').select('event_type, lost_days, event_date, status').gte('event_date', y),
      supabase.from('work_permits').select('valid_to, status').eq('status', 'open'),
      supabase.from('walkdowns').select('due_date, status').not('status', 'in', '(closed,void)'),
    ]);
    const now = new Date().toISOString();
    const c = (t: string) => (ev ?? []).filter((e) => e.event_type === t).length;
    const lastLti = (ev ?? []).filter((e) => e.event_type === 'lti').map((e) => e.event_date).sort().pop();
    const safeDays = lastLti ? Math.floor((Date.now() - new Date(lastLti).getTime()) / 864e5) : null;
    const pmLate = (pm ?? []).filter((p) => p.valid_to && p.valid_to < now).length;
    const wkLate = (wk ?? []).filter((w) => w.due_date && w.due_date < now.slice(0, 10)).length;
    extra = [
      { l: 'Kazasız gün', v: safeDays === null ? 'Yıl boyu' : String(safeDays), s: `${c('lti')} kayıp günlü kaza · ${(ev ?? []).reduce((a, e) => a + Number(e.lost_days ?? 0), 0)} kayıp gün`, tone: c('lti') ? 'warn' : 'ok', icon: HardHat, href: '/app/site/isg' },
      { l: 'Ramak kala (yıl)', v: String(c('near_miss')), s: `${c('observation')} gözlem · raporlama kültürü`, icon: AlertTriangle, href: '/app/site/isg?s=open' },
      { l: 'Açık çalışma izni', v: String((pm ?? []).length), s: pmLate ? `${pmLate} süresi geçmiş` : 'Süresi geçen yok', tone: pmLate ? 'danger' : undefined, icon: KeyRound, href: '/app/site/permits?s=open' },
      { l: 'Açık yürüyüş bulgusu', v: String((wk ?? []).length), s: `${wkLate} termini geçmiş`, tone: wkLate ? 'warn' : undefined, icon: Footprints, href: '/app/site/yuruyus' },
    ];
  }
  if (app.key === 'qaqc') {
    const [{ data: n }, { data: ir }] = await Promise.all([supabase.from('ncr').select('severity, status, due_date'), supabase.from('inspection_requests').select('result')]);
    const open = (n ?? []).filter((x) => !['closed', 'void'].includes(x.status));
    const done = (ir ?? []).filter((x) => x.result && x.result !== 'pending');
    const rej = done.filter((x) => x.result === 'rejected').length;
    const late = open.filter((x) => x.due_date && x.due_date < new Date().toISOString().slice(0, 10)).length;
    const fpy = done.length ? Math.round(((done.length - rej) / done.length) * 100) : null;
    extra = [
      { l: 'Açık NCR', v: String(open.length), s: `${open.filter((x) => x.severity === 'critical').length} kritik · ${open.filter((x) => x.severity === 'major').length} majör`, tone: open.some((x) => x.severity === 'critical') ? 'danger' : undefined, icon: ShieldAlert, href: '/app/site/ncr' },
      { l: 'Termini geçen NCR', v: String(late), tone: late ? 'warn' : 'ok', icon: Clock, href: '/app/site/ncr' },
      { l: 'IR ilk seferde kabul', v: fpy === null ? '—' : `${fpy}%`, s: `${done.length} sonuçlanan · ${rej} ret`, tone: fpy !== null && fpy < 85 ? 'warn' : 'ok', icon: CheckCircle2, ring: fpy ?? undefined, href: '/app/site/ir' },
      { l: 'Bekleyen IR', v: String((ir ?? []).filter((x) => !x.result || x.result === 'pending').length), icon: SearchCheck, href: '/app/site/ir' },
    ];
  }
  if (counts) {
    const mrOpen = counts.mrOpen ?? 0, wait = counts.mrWaiting ?? 0;
    extra = [
      { l: 'Açık MR', v: String(mrOpen), s: `${wait} onay bekliyor`, tone: wait ? 'warn' : undefined, icon: FilePlus2, href: '/app/requisitions', ring: mrOpen ? Math.round(((mrOpen - wait) / mrOpen) * 100) : undefined },
      { l: 'Açık RFQ', v: String(counts.rfqOpen ?? 0), s: 'Teklif toplanıyor', icon: FileQuestion, href: '/app/rfq?f_status=open' },
      { l: 'Açık PO', v: String(counts.poOpen ?? 0), s: 'Teslim ve takipte', icon: ShoppingCart, href: '/app/orders' },
    ];
  }
  const regTiles: K[] = tiles.map(({ r, total, open }) => ({
    l: r.title.replace(/\s*\(.*\)$/, ''), v: String(open ?? total), s: open !== null ? `açık · toplam ${total}` : 'kayıt', icon: REG_ICON[r.key], href: `/app/site/${r.key}`,
    ring: open !== null && total ? Math.round(((total - open) / total) * 100) : undefined,
  }));
  const quick = QUICK[app.key] ?? [];
  // Son kayıtlar: satın almada MR ve PO; kayıt defterli modüllerde ilk defter
  const recent: { title: string; href: string; rows: { href: string; code: string; text: string; s?: string; sl?: string; when?: string }[] }[] = [];
  if (app.key === 'procurement') {
    const [{ data: mrs }, { data: pos }] = await Promise.all([
      supabase.from('v_mr').select('id, number, title, status, created_at').order('created_at', { ascending: false }).limit(6),
      supabase.from('v_po').select('id, number, title, vendor_name, status, created_at').order('created_at', { ascending: false }).limit(6),
    ]);
    recent.push({ title: 'Son talepler', href: '/app/requisitions', rows: (mrs ?? []).map((m: any) => ({ href: `/app/requisitions/${m.id}`, code: m.number, text: m.title, s: m.status, sl: STATUS[m.status]?.label, when: m.created_at })) });
    recent.push({ title: 'Son siparişler', href: '/app/orders', rows: (pos ?? []).map((m: any) => ({ href: `/app/orders/${m.id}`, code: m.number, text: m.vendor_name ? `${m.vendor_name} · ${m.title}` : m.title, s: m.status, sl: STATUS[m.status]?.label, when: m.created_at })) });
  } else if (regs[0]) {
    const r = regs[0];
    const tf = r.fields.find((f) => f.list && f.key !== 'project_id' && f.key !== 'number' && !f.options && !f.ref && f.type !== 'date');
    const { data } = await supabase.from(r.table).select('*').order('created_at', { ascending: false }).limit(6);
    recent.push({ title: `Son kayıtlar · ${r.title.replace(/\s*\(.*\)$/, '')}`, href: `/app/site/${r.key}`, rows: (data ?? []).map((x: any) => ({ href: `/app/site/${r.key}?id=${x.id}`, code: x.number ?? '', text: tf ? String(x[tf.key] ?? '') : '', s: r.status ? x[r.status.key] : undefined, sl: r.status?.flow.find(([k]) => k === x[r.status!.key])?.[1], when: x.created_at })) });
  }
  const first = displayName(profile).split(' ')[0];

  return (
    <div>
      <PageHead title={app.name} kicker={`${app.group ? 'Supply Chain' : 'Modül'} · ${first} için özet`}>
        <Link href="/app" className="btn-ghost">Tüm modüller</Link>
        {quick[0] && <Link href={quick[0].href} className="btn-gold">{quick[0].label}</Link>}
      </PageHead>
      <div className="space-y-5 p-4 sm:p-6">
        <p className="max-w-3xl text-[13px] text-muted">{app.desc}</p>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-5">
            {extra.length > 0 && <StatGrid cols={extra.length === 3 ? 3 : 4}>{extra.map((x) => <Stat key={x.l} label={x.l} value={x.v} sub={x.s} tone={x.tone} icon={x.icon} href={x.href} ring={x.ring} />)}</StatGrid>}
            {quick.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Hızlı işlemler</p>
                <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">{quick.map((q) => <QuickAction key={q.href} {...q} />)}</div>
              </div>)}
            {regTiles.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Kayıt defterleri · kapanma oranı</p>
                <StatGrid cols={regTiles.length >= 4 ? 4 : 3}>{regTiles.map((x) => <Stat key={x.l} label={x.l} value={x.v} sub={x.s} icon={x.icon} href={x.href} ring={x.ring} tone={x.ring !== undefined && x.ring < 50 ? 'warn' : 'gold'} />)}</StatGrid>
              </div>)}
            {recent.length > 0 && (
              <div className={`grid gap-5 ${recent.length > 1 ? 'lg:grid-cols-2' : ''}`}>
                {recent.map((g) => (
                  <Section key={g.title} title={g.title} action={<More href={g.href} />} pad={false}>
                    {g.rows.length ? <ul className="divide-y divide-border/70">{g.rows.map((x) => (
                      <li key={x.href}><Link href={x.href} className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-surface-2/50">
                        <span className="min-w-0 flex-1"><span className="block truncate text-[13px]">{x.text || x.code}</span><span className="code block truncate text-muted">{x.code}{x.when ? ` · ${ago(x.when)}` : ''}</span></span>
                        {x.s && <StatusPill s={x.s} label={x.sl} />}
                      </Link></li>))}</ul> : <Empty compact title="Henüz kayıt yok" />}
                  </Section>))}
              </div>)}
          </div>
          <Suspense fallback={<Section title="Sizi bekleyenler"><div className="h-24 animate-pulse rounded-xl bg-surface-2" /></Section>}>
            <ModAlerts keys={ALERTS[app.key] ?? []} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

/** Uyarılar ayrı yüklenir: sayfanın geri kalanı uyarı sorgularını beklemez. */
async function ModAlerts({ keys }: { keys: string[] }) {
  const { supabase } = await requireActive();
  const mine = keys.length ? (await alertCenter(supabase)).filter((a) => keys.includes(a.key) && a.rows.length) : [];
  const tone = { r: 'danger', a: 'warn', b: 'gold' } as const;
  const order = { r: 0, a: 1, b: 2 } as const;
  return (
    <Section title="Sizi bekleyenler" sub={mine.length ? `${mine.reduce((a, x) => a + x.rows.length, 0)} kayıt, ${mine.length} başlık` : undefined} action={<Link href="/app/alerts" className="text-[12px] text-gold">Uyarı merkezi</Link>} pad={false} className="xl:sticky xl:top-4 xl:self-start">
      {mine.length ? (
        <div className="p-1.5">{mine.sort((a, b) => order[a.level] - order[b.level]).map((a) => <ActionRow key={a.key} href={`/app/alerts?u=${a.key}`} title={a.title} sub={a.why} n={a.rows.length} tone={tone[a.level]} />)}</div>
      ) : <Empty compact icon={CheckCircle2} title="Bekleyen iş yok" text="Bu modülde süresi geçen, onay bekleyen ya da eksik kalan kayıt bulunmuyor." />}
    </Section>
  );
}
