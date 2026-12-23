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
import { STATUS, ago, fmtNum } from '@/lib/format';
import RecordPeek from '@/components/RecordPeek';
import { tx } from '@/lib/tx';

/**
  * Module home page (UX Board round 44 · U-05, U-10):
  * 1) Waiting for you (module alerts, click for the filtered list)
  * 2) Indicators (card with icon, open/total ring)
  * 3) Quick actions (most frequently created records)
  * Menu shortcuts were removed: the same links are already in the sidebar.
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
    { href: '/app/requisitions/new', icon: FilePlus2, label: 'Add MR', sub: 'Requisition with WPS and cost code' },
    { href: '/app/requisitions?f_status=approved', icon: FileQuestion, label: 'MRs awaiting RFQ', sub: 'Approved, not yet out for quotation', tone: 'info' },
    { href: '/app/orders/new', icon: PackagePlus, label: 'Add PO', sub: 'From an award or direct' },
    { href: '/app/expediting', icon: Radar, label: 'Expediting', sub: 'Items with ROS risk', tone: 'warn' },
  ],
  logistics: [
    { href: '/app/tracking', icon: MapIcon, label: 'Vehicle tracking', sub: 'Live map · wall screen' },
    { href: '/app/shipments', icon: Truck, label: 'Shipments', sub: 'Commercial record, PO link', tone: 'info' },
    { href: '/app/shipments/voyages', icon: Ship, label: 'Voyages', sub: 'Physical transport' },
    { href: '/app/tracking/driver', icon: Smartphone, label: 'Driver app', sub: 'Location and notifications on the phone', tone: 'muted' },
  ],
  wms: [
    { href: '/app/warehouse/new?tur=receipt', icon: PackageCheck, label: 'Receive goods', sub: 'Receipt against a PO line' },
    { href: '/app/warehouse/new?tur=withdrawal', icon: Boxes, label: 'Material issue', sub: 'To site / work order', tone: 'info' },
    { href: '/app/warehouse/transfer', icon: ArrowLeftRight, label: 'Transfer', sub: '4-step wizard' },
    { href: '/app/warehouse/3d', icon: Shapes, label: '3D warehouse', sub: 'Map, walkthrough, designer', tone: 'muted' },
  ],
  hse: [
    { href: '/app/site/isg?yeni=1', icon: AlertTriangle, label: 'Report incident', sub: 'Near miss, first aid, accident', tone: 'danger' },
    { href: '/app/site/permits?yeni=1', icon: KeyRound, label: 'Open work permit', sub: 'Hot work, work at height…', tone: 'warn' },
    { href: '/app/site/yuruyus?yeni=1', icon: Footprints, label: 'Site walkdown', sub: 'Finding and due date' },
  ],
  qaqc: [
    { href: '/app/site/ncr/scan', icon: QrCode, label: 'Scan QR · open NCR', sub: 'Record directly from the location', tone: 'danger' },
    { href: '/app/site/ir?yeni=1', icon: SearchCheck, label: 'Inspection request (IR)', sub: 'ITP hold point' },
    { href: '/app/site/ncr/locations', icon: Building2, label: 'Floor plans', sub: 'Locations and QR', tone: 'muted' },
  ],
  saha: [
    { href: '/app/site/daily', icon: NotebookPen, label: 'Daily report', sub: 'Weather, crew, production' },
    { href: '/app/site/puantaj?yeni=1', icon: Users, label: 'Enter timesheet', sub: 'Man-hours', tone: 'info' },
    { href: '/app/site/kira?yeni=1', icon: Clock, label: 'Hire and rentals', sub: 'Scaffolding, containers', tone: 'muted' },
  ],
};

export default async function ModHome({ params }: { params: { app: string } }) {
  if (params.app === 'qaqc') redirect('/app/qaqc'); // Board 47: QA/QC has its own home page
  if (params.app === 'saha') redirect('/app/mod/site'); // the site centre replaced this overview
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

  // Module-specific top indicators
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
      { l: tx('Accident-free days'), v: safeDays === null ? tx('All year') : String(safeDays), s: tx('{n} lost-time accidents · {d} lost days', { n: c('lti'), d: (ev ?? []).reduce((a, e) => a + Number(e.lost_days ?? 0), 0) }), tone: c('lti') ? 'warn' : 'ok', icon: HardHat, href: '/app/site/isg' },
      { l: tx('Near misses (year)'), v: String(c('near_miss')), s: tx('{n} observations · reporting culture', { n: c('observation') }), icon: AlertTriangle, href: '/app/site/isg?s=open' },
      { l: tx('Open work permits'), v: String((pm ?? []).length), s: pmLate ? tx('{n} expired', { n: pmLate }) : tx('None expired'), tone: pmLate ? 'danger' : undefined, icon: KeyRound, href: '/app/site/permits?s=open' },
      { l: tx('Open walkdown findings'), v: String((wk ?? []).length), s: tx('{n} past due', { n: wkLate }), tone: wkLate ? 'warn' : undefined, icon: Footprints, href: '/app/site/yuruyus' },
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
      { l: tx('NCRs still open'), v: String(open.length), s: tx('{c} critical · {m} major', { c: open.filter((x) => x.severity === 'critical').length, m: open.filter((x) => x.severity === 'major').length }), tone: open.some((x) => x.severity === 'critical') ? 'danger' : undefined, icon: ShieldAlert, href: '/app/site/ncr' },
      { l: tx('Overdue NCRs'), v: String(late), tone: late ? 'warn' : 'ok', icon: Clock, href: '/app/site/ncr' },
      { l: tx('IR first-pass acceptance'), v: fpy === null ? '—' : `${fpy}%`, s: tx('{d} completed · {r} rejected', { d: done.length, r: rej }), tone: fpy !== null && fpy < 85 ? 'warn' : 'ok', icon: CheckCircle2, ring: fpy ?? undefined, href: '/app/site/ir' },
      { l: tx('Pending IRs'), v: String((ir ?? []).filter((x) => !x.result || x.result === 'pending').length), icon: SearchCheck, href: '/app/site/ir' },
    ];
  }
  if (counts) {
    const mrOpen = counts.mrOpen ?? 0, wait = counts.mrWaiting ?? 0;
    extra = [
      { l: tx('Open MRs'), v: String(mrOpen), s: tx('{n} awaiting approval', { n: wait }), tone: wait ? 'warn' : undefined, icon: FilePlus2, href: '/app/requisitions',  },
      { l: tx('Open RFQs list'), v: String(counts.rfqOpen ?? 0), s: tx('Quotes being collected'), icon: FileQuestion, href: '/app/rfq?f_status=open' },
      { l: tx('Open POs'), v: String(counts.poOpen ?? 0), s: tx('In delivery and follow-up'), icon: ShoppingCart, href: '/app/orders' },
    ];
  }
  const regTiles: K[] = tiles.map(({ r, total, open }) => ({
    l: r.title.replace(/\s*\(.*\)$/, ''), v: String(open ?? total), s: open !== null ? tx('open · {n} total', { n: total }) : tx('records'), icon: REG_ICON[r.key], href: `/app/site/${r.key}`,
    ring: open !== null && total ? Math.round(((total - open) / total) * 100) : undefined,
  }));
  const quick = QUICK[app.key] ?? [];
    // Recent records: MR and PO for procurement; the first register for register-based modules
  const recent: { title: string; href: string; rows: { href: string; code: string; text: string; s?: string; sl?: string; when?: string; job?: string; amount?: string; peek?: { kind: string; rows: [string, string][] } }[] }[] = [];
  if (app.key === 'procurement') {
    const [{ data: mrs }, { data: pos }] = await Promise.all([
      supabase.from('v_mr').select('id, number, title, status, job_no, est_total, created_at').order('created_at', { ascending: false }).limit(6),
      supabase.from('v_po').select('id, number, title, vendor_name, status, job_no, currency, net_total, created_at').order('created_at', { ascending: false }).limit(6),
    ]);
    // Amounts come from the views and are empty for users who may not see prices.
    const money = (v: number | null, c?: string | null) => (v === null || v === undefined ? undefined : `${fmtNum(v, 0)}${c ? ` ${c}` : ''}`);
    const extraOf = (m: any, kind: string, amount: string | undefined, vendor?: string) => ({ job: m.job_no, amount,
      peek: ['waiting', 'pending'].includes(m.status) && amount ? { kind, rows: [[tx('Number'), m.number], [tx('Project'), m.job_no ?? '—'], ...(vendor ? [[tx('Vendor'), vendor] as [string, string]] : [])] as [string, string][] } : undefined });
    recent.push({ title: tx('Recent requisitions'), href: '/app/requisitions', rows: (mrs ?? []).map((m: any) => ({ ...extraOf(m, tx('Material requisition'), money(m.est_total)), href: `/app/requisitions/${m.id}`, code: m.number, text: m.title, s: m.status, sl: STATUS[m.status]?.label, when: m.created_at })) });
    recent.push({ title: tx('Recent orders'), href: '/app/orders', rows: (pos ?? []).map((m: any) => ({ ...extraOf(m, tx('Purchase order'), money(m.net_total, m.currency), m.vendor_name), href: `/app/orders/${m.id}`, code: m.number, text: m.vendor_name ? `${m.vendor_name} · ${m.title}` : m.title, s: m.status, sl: STATUS[m.status]?.label, when: m.created_at })) });
  } else if (regs[0]) {
    const r = regs[0];
    const tf = r.fields.find((f) => f.list && f.key !== 'project_id' && f.key !== 'number' && !f.options && !f.ref && f.type !== 'date');
    const { data } = await supabase.from(r.table).select('*').order('created_at', { ascending: false }).limit(6);
    recent.push({ title: `${tx('Recent records')} · ${r.title.replace(/\s*\(.*\)$/, '')}`, href: `/app/site/${r.key}`, rows: (data ?? []).map((x: any) => ({ href: `/app/site/${r.key}?id=${x.id}`, code: x.number ?? '', text: tf ? String(x[tf.key] ?? '') : '', s: r.status ? x[r.status.key] : undefined, sl: r.status?.flow.find(([k]) => k === x[r.status!.key])?.[1], when: x.created_at })) });
  }
  const first = displayName(profile).split(' ')[0];

  return (
    <div>
      <PageHead title={app.name} kicker={`${app.group ? tx('Supply Chain') : tx('Module')} · ${tx('summary for {name}', { name: first })}`}>
        <Link href="/app" className="btn-ghost">{tx('All modules')}</Link>
        {quick[0] && <Link href={quick[0].href} className="btn-gold">{tx(quick[0].label)}</Link>}
      </PageHead>
      <div className="space-y-5 p-4 sm:p-6">
        <p className="max-w-3xl text-[13px] text-muted">{app.desc}</p>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-5">
            {extra.length > 0 && <StatGrid cols={extra.length === 3 ? 3 : 4}>{extra.map((x) => <Stat key={x.l} label={x.l} value={x.v} sub={x.s} tone={x.tone} icon={x.icon} href={x.href} ring={x.ring} />)}</StatGrid>}
            {quick.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Quick actions')}</p>
                <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">{(app.key === 'procurement' ? quick.slice(1) : quick).map((q) => <QuickAction key={q.href} {...q} label={tx(q.label)} sub={q.sub ? tx(q.sub) : undefined} />)}</div>
              </div>)}
            {regTiles.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Registers · closure rate')}</p>
                <StatGrid cols={regTiles.length >= 4 ? 4 : 3}>{regTiles.map((x) => <Stat key={x.l} label={x.l} value={x.v} sub={x.s} icon={x.icon} href={x.href} ring={x.ring} tone={x.ring !== undefined && x.ring < 50 ? 'warn' : 'gold'} />)}</StatGrid>
              </div>)}
            {recent.length > 0 && (
              <div className={`grid grid-cols-1 gap-5 ${recent.length > 1 ? 'lg:grid-cols-2' : ''}`}>
                {recent.map((g) => (
                  <Section key={g.title} title={g.title} action={<More href={g.href} />} pad={false}>
                    {g.rows.length ? <ul className="divide-y divide-border/70">{g.rows.map((x) => (
                      <li key={x.href} className="flex items-center gap-2 pe-3 transition hover:bg-surface-2/50"><Link href={x.href} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5">
                        <span className="min-w-0 flex-1"><span className="block truncate text-[13px]">{x.text || x.code}</span><span className="code block truncate text-muted">{x.code}{x.when ? ` · ${ago(x.when)}` : ''}</span>{x.job && <span className="block truncate text-[12px] text-muted">{tx('Project')} {x.job}</span>}</span>
                        <span className="flex shrink-0 flex-col items-end gap-1">{x.amount && <b className="text-[13px] tabular-nums">{x.amount}</b>}{x.s && <StatusPill s={x.s} label={x.sl} />}</span></Link>
                        {x.peek && <RecordPeek kind={x.peek.kind} title={x.text || x.code} href={x.href} amount={x.amount!} rows={x.peek.rows} />}</li>))}</ul> : <Empty compact title={tx('No records yet')} />}
                  </Section>))}
              </div>)}
          </div>
          <Suspense fallback={<Section title={tx('Waiting for you')}><div className="h-24 animate-pulse rounded-xl bg-surface-2" /></Section>}>
            <ModAlerts keys={ALERTS[app.key] ?? []} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

/** Alerts load separately: the rest of the page does not wait for the alert queries. */
async function ModAlerts({ keys }: { keys: string[] }) {
  const { supabase } = await requireActive();
  const mine = keys.length ? (await alertCenter(supabase, keys)).filter((a) => keys.includes(a.key) && a.rows.length) : [];
  const tone = { r: 'danger', a: 'warn', b: 'gold' } as const;
  const order = { r: 0, a: 1, b: 2 } as const;
  return (
    <Section title={tx('Waiting for you')} sub={mine.length ? tx('{n} records, {h} topics', { n: mine.reduce((a, x) => a + x.rows.length, 0), h: mine.length }) : undefined} action={<Link href="/app/alerts" className="text-[12px] text-gold">{tx('Alert center')}</Link>} pad={false} className="xl:sticky xl:top-4 xl:self-start">
      {mine.length ? (
        <div className="p-1.5">{mine.sort((a, b) => order[a.level] - order[b.level]).map((a) => <ActionRow key={a.key} href={`/app/alerts?u=${a.key}`} title={a.title} sub={a.why} n={a.rows.length} tone={tone[a.level]} />)}</div>
      ) : <Empty compact icon={CheckCircle2} title={tx('Nothing pending')} text={tx('This module has no overdue, pending-approval or incomplete records.')} />}
    </Section>
  );
}
