'use client';
import { prioLabel } from '@/lib/tasks';
import { tx, L, uiLocale } from '@/lib/tx';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MlMap } from 'maplibre-gl';
import { Monitor, X, Search, Pause, Play, ChevronUp, ChevronDown, Smartphone, FileText, Route } from 'lucide-react';
import type { LgData, LgTrip } from '@/lib/lojistik';
import { WPS_NAME } from '@/lib/lojistik';
import type { MapPoint, MapRoute } from './MapView';
import { SEED_NOW, STL, STC, VTL, LTL, LTC, TRL, SRC, RK, stKey, fmt, fmtY, ms, money, kg, ago, days, geo, pos, isExc, isTeam, TRK, type Geo } from './calc';

const MapView = dynamic(() => import('./MapView'), { ssr: false, loading: () => <div className="absolute inset-0 flex items-center justify-center text-sm text-muted">{tx('Loading map…')}</div> });

const PANEL_W = 440, DRAWER_H = 330;
type Tab = 'ozet' | 'sozlesme' | 'yuk' | 'zincir' | 'sofor' | 'gorev' | 'not' | 'belge' | 'olay';
const STATUS_KEYS: [string, string][] = L([['IN_TRANSIT', 'On the way'], ['DELAYED', 'Behind schedule'], ['BORDER', 'Border/Customs'], ['ON_FERRY', 'On the ferry'], ['LOADING', 'Loading'], ['ARRIVED', 'At site']]);
const TRL_KEYS = ['ALL', 'NONE', 'CURTAIN', 'REEFER', 'CONTAINER', 'FLATBED', 'LOWBED', 'EXT_LOWBED', 'MODULAR'];

export default function LojistikClient({ data }: { data: LgData }) {
  const G = useMemo(() => Object.fromEntries(data.trips.map((t) => [t.code, geo(t)])) as Record<string, Geo>, [data]);
  const insp = useMemo(() => Object.fromEntries(data.trips.map((t) => [t.code, t.consignments.some((c) => c.owner === 'OWN' && c.po && data.chain[c.po]?.inspection)])), [data]);
  const [tick, setTick] = useState(0);
  const [mult, setMult] = useState(1);
  const [now, setNow] = useState(() => Date.now());
  const anchor = useRef({ real: Date.now(), sim: Date.now() });
  const [playing, setPlaying] = useState(true);
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [focus, setFocus] = useState(true);
  const [tab, setTab] = useState<Tab>('ozet');
  const [q, setQ] = useState('');
  const [stF, setStF] = useState<string[]>([]);
  const [lt, setLt] = useState({ FTL: true, OOG: true, LTL: true } as Record<string, boolean>);
  const [inspF, setInspF] = useState<'ALL' | 'YES' | 'NO'>('ALL');
  const [trl, setTrl] = useState('ALL');
  const [gOpen, setGOpen] = useState(false);
  const [wall, setWall] = useState(false);
  const [, force] = useState(0);
  const mapRef = useRef<MlMap | null>(null);
  const hoverT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tour = useRef(0);

  // Clock: real time (1×) by default. 10× / 60× can be picked for presentations; positions freeze when paused.
  useEffect(() => { anchor.current = { real: Date.now(), sim: now }; }, [mult, playing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const id = setInterval(() => { setTick((x) => x + 1); if (playing) setNow(anchor.current.sim + (Date.now() - anchor.current.real) * mult); }, 1000); return () => clearInterval(id); }, [playing, mult]);
  const byCode = useMemo(() => Object.fromEntries(data.trips.map((t) => [t.code, t])) as Record<string, LgTrip>, [data]);

  // Wall screen: focus on a problem vehicle every 8 s
  useEffect(() => {
    if (!wall || tick % 8 !== 0) return;
    const list = data.trips.filter((t) => visible(t) && isExc(t, now));
    if (!list.length) return;
    tour.current = (tour.current + 1) % list.length;
    setSel(list[tour.current].code); setFocus(true); setTab('ozet');
  }, [tick, wall]); // eslint-disable-line react-hooks/exhaustive-deps

  const ql = q.trim().toLocaleLowerCase('tr-TR');
  const tKey = (t: LgTrip) => (t.trailer ? t.trailer.type : 'NONE');
  const fBase = (t: LgTrip) => lt[t.load_type] && (!ql || `${t.vehicle.plate} ${t.code} ${t.driver.name} ${t.vehicle.carrier} ${t.consignments.map((c) => `${c.po ?? ''} ${c.desc} ${c.third_party ?? ''}`).join(' ')}`.toLocaleLowerCase('tr-TR').includes(ql));
  const fInsp = (t: LgTrip) => inspF === 'ALL' || (inspF === 'YES') === insp[t.code];
  const fTrl = (t: LgTrip) => trl === 'ALL' || tKey(t) === trl;
  const fSt = (t: LgTrip) => !stF.length || stF.includes(stKey(t));
  const visible = (t: LgTrip) => fBase(t) && fInsp(t) && fTrl(t) && fSt(t);
  const vis = data.trips.filter(visible);
  const sortEta = (a: LgTrip, b: LgTrip) => (+(a.status === 'ARRIVED') - +(b.status === 'ARRIVED')) || ms(a.eta_system) - ms(b.eta_system);
  const list = vis.slice().sort(sortEta);
  const anyFilter = stF.length > 0 || inspF !== 'ALL' || trl !== 'ALL' || !lt.FTL || !lt.OOG || !lt.LTL || !!q;
  const clearF = () => { setStF([]); setInspF('ALL'); setTrl('ALL'); setLt({ FTL: true, OOG: true, LTL: true }); setQ(''); };
  const selT = sel ? byCode[sel] : null;
  const pick = (code: string, t: Tab = 'ozet') => { setSel(code); setFocus(true); setTab(t); setHover(null); };

  // Map data
  const P = (t: LgTrip) => pos(t, G[t.code], now);
  const points: MapPoint[] = vis.map((t) => { const p = P(t); const resting = p.phase.kind === 'break' || p.phase.kind === 'rest'; return { id: t.code, lng: p.lng, lat: p.lat, color: STC[t.status] ?? '#64748B', risk: t.risk, plate: t.vehicle.plate, size: sel === t.code ? 10 : hover === t.code ? 9 : t.vehicle.type === 'TRAILER' ? 7.5 : 6.5, op: resting && sel !== t.code ? 0.55 : 1, show: sel === t.code || hover === t.code }; });
  const routeOf = (t: LgTrip, kind: MapRoute['kind']): MapRoute => { const p = P(t); return { id: t.code, kind, coords: t.route.map((r) => [r.lng, r.lat]), done: [...t.route.slice(0, p.seg).map((r) => [r.lng, r.lat] as [number, number]), [p.lng, p.lat]] }; };
  const routes: MapRoute[] = [];
  if (hover && hover !== sel && byCode[hover]) routes.push(routeOf(byCode[hover], 'hov'));
  if (selT) routes.push(routeOf(selT, 'sel'));
  const sites = data.projects.map((p) => ({ code: p.code, lng: p.lng, lat: p.lat }));
  const selPos = selT ? P(selT) : null;
  const mapFocus = selT && focus && selPos ? { lng: selPos.lng, lat: selPos.lat, padRight: PANEL_W, padBottom: gOpen ? DRAWER_H : 0, zoom: 6 } : null;

  const onHover = (id: string | null) => { clearTimeout(hoverT.current); if (id) setHover(id); else hoverT.current = setTimeout(() => setHover(null), 250); };
  const hovT = hover ? byCode[hover] : null;
  let card: { left: number; top: number } | null = null;
  if (hovT && mapRef.current) {
    const p = P(hovT); const pt = mapRef.current.project([p.lng, p.lat]); const c = mapRef.current.getContainer();
    card = { left: Math.min(Math.max(8, pt.x + 16), c.clientWidth - (selT ? PANEL_W : 0) - 288), top: Math.min(Math.max(8, pt.y - 20), c.clientHeight - 200) };
  }

  const counts = STATUS_KEYS.map(([k, l]) => ({ k, l, n: data.trips.filter((t) => fBase(t) && fInsp(t) && fTrl(t) && stKey(t) === k).length, on: stF.includes(k) }));
  const inspBase = data.trips.filter((t) => fBase(t) && fTrl(t) && fSt(t));
  const trlBase = data.trips.filter((t) => fBase(t) && fInsp(t) && fSt(t));
  const layers = (['FTL', 'OOG', 'LTL'] as const).map((k) => ({ k, n: data.trips.filter((t) => t.load_type === k).length, on: lt[k] }));
  const kpi = { total: vis.length, moving: vis.filter((t) => t.status === 'IN_TRANSIT').length, risk: vis.filter((t) => t.risk).length, oog: vis.filter((t) => t.load_type === 'OOG').length, ltl: vis.filter((t) => t.load_type === 'LTL').length,
    tons: kg(vis.reduce((a, t) => a + t.consignments.filter((c) => c.owner === 'OWN').reduce((x, c) => x + c.weight_kg, 0), 0)), freight: money(vis.reduce((a, t) => a + t.freight_eur, 0)) };
  const feed = vis.flatMap((t) => t.reports.map((r) => ({ ...r, plate: t.vehicle.plate, proj: t.project }))).sort((a, b) => (b.ts < a.ts ? -1 : 1)).slice(0, 16);

  const map = (dark: boolean) => (
    <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
      <MapView dark={dark} points={points} routes={routes} sites={sites} focus={mapFocus} onHover={onHover} onPick={(id) => pick(id)} onMap={(m) => { mapRef.current = m; }} onMove={() => hover && force((x) => x + 1)} />
      {hovT && card && (
        <div className="absolute z-40 w-[272px]" style={{ left: card.left, top: card.top }} onMouseEnter={() => clearTimeout(hoverT.current)} onMouseLeave={() => onHover(null)}>
          <div className="space-y-2 rounded-xl border border-border bg-surface p-3 text-[12px] shadow-2xl">
            <div className="flex items-center justify-between gap-2"><strong className="font-mono text-[15px]">{hovT.vehicle.plate}</strong><Pill s={hovT.status} /></div>
            <p className="text-[11px] text-muted">{VTL[hovT.vehicle.type]} · {LTL[hovT.load_type]}</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1"><dt className="text-muted">{tx('Departed')}</dt><dd>{fmt(hovT.departed, true)}</dd><dt className="text-muted">ETA</dt><dd className="font-semibold">{fmt(hovT.eta_system, true)}</dd><dt className="text-muted">{tx('Position')}</dt><dd>{(() => { const p = P(hovT); return p.prev && p.next && p.prev !== p.next ? `${p.prev} → ${p.next}` : hovT.place; })()}</dd></dl>
            {(() => { const ph = P(hovT); return <p className="text-[11px]"><span className="font-semibold">{ph.phase.label}</span>{ph.phase.left ? ` · ${ph.phase.left}` : ''}{ph.speed ? ` · ${ph.speed} ${tx('km/h')}` : ''}</p>; })()}
            {hovT.risk && <p className="rounded-md border border-warn/40 bg-warn/10 px-2 py-1 text-[11px] font-medium text-warn">{tx('Need-date risk')}</p>}
            <button onClick={() => pick(hovT.code)} className="btn-gold !px-3 !py-1.5 text-[12px]">{tx('Show more')}</button>
          </div>
        </div>)}
      {!wall && (
        <button onClick={() => setGOpen((o) => !o)} className="absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full bg-ink px-4 py-2 text-[12px] font-semibold text-canvas shadow-lg" style={{ bottom: gOpen ? DRAWER_H + 8 : 12, marginLeft: selT ? -PANEL_W / 2 : 0 }}>
          {gOpen ? <>{tx('Close timeline')} <ChevronDown size={14} /></> : <>{tx('Timeline')} <ChevronUp size={14} /></>}</button>)}
      {!wall && gOpen && <Timeline trips={list} sel={selT} pos={selPos} now={now} right={selT ? PANEL_W : 0} onPick={pick} hover={hover} setHover={setHover} />}
      {selT && <Panel t={selT} p={selPos!} data={data} now={now} tab={tab} setTab={setTab} focus={focus} setFocus={setFocus} insp={insp[selT.code]} onClose={() => { setSel(null); setFocus(false); }} dark={dark} />}
    </div>);

  if (wall) return (
    <div className="flex h-screen flex-col bg-[#0B121C] text-[#F8FAFC]">
      <header className="flex flex-wrap items-center gap-4 px-6 py-3">
        <div><p className="text-[11px] tracking-[0.18em] text-[#94A3B8]">{tx('IMECEOS · LOGISTICS CONTROL ROOM')}</p><h1 className="text-[20px] font-semibold">{tx('Wall screen')}</h1></div>
        <p className="flex-1 text-[12px] text-[#94A3B8]">{tx('Filters stay applied. Every 8 seconds the view focuses on a vehicle with a problem.')}</p>
        <span className="text-[14px] font-semibold">{fmt(now, true)}</span>
        <button onClick={() => { setWall(false); setSel(null); }} className="rounded-lg bg-[#F8FAFC] px-4 py-2 text-[12px] font-semibold text-[#0F172A]">{tx('Back to normal view')}</button>
      </header>
      <div className="grid grid-cols-2 gap-2.5 px-6 pb-3 sm:grid-cols-4 xl:grid-cols-7">
        {([[tx('Active trips'), kpi.total], [tx('On the way'), kpi.moving], [tx('ROS risk'), kpi.risk], [tx('Out of gauge'), kpi.oog], [tx('Part load'), kpi.ltl], [tx('Our cargo'), kpi.tons], [tx('Freight'), kpi.freight]] as [string, any][]).map(([l, v]) => (
          <div key={l} className="rounded-xl border border-[#23324A] bg-[#152131] px-4 py-2.5"><p className="text-[11px] text-[#94A3B8]">{l}</p><p className={`text-[24px] font-bold ${l === tx('ROS risk') ? 'text-[#FDBA74]' : ''}`}>{v}</p></div>))}
      </div>
      <div className="flex min-h-0 flex-1 gap-3 px-6 pb-6">
        <div className="relative flex min-w-0 flex-1 overflow-hidden rounded-xl border border-[#23324A]">{map(true)}</div>
        <aside className="hidden w-[340px] shrink-0 flex-col rounded-xl border border-[#23324A] bg-[#111A27] lg:flex">
          <p className="border-b border-[#23324A] px-4 py-3 text-[14px] font-semibold">{tx('Driver reports · live')}</p>
          <div className="flex-1 overflow-y-auto px-4">{feed.map((f, i) => <div key={i} className="border-b border-[#1E2B3D] py-2.5"><p className="text-[11px] font-semibold text-[#7DD3FC]">{f.plate} · {f.proj} · {fmt(f.ts, true)}</p><p className="text-[12px] text-[#E2E8F0]">{f.text}</p></div>)}</div>
        </aside>
      </div>
    </div>);

  return (
    <div className="flex h-screen min-w-0 flex-col">
      <header className="flex flex-wrap items-end gap-3 border-b border-border px-5 py-3">
        <div className="me-2"><p className="kicker">{tx('Supply chain · logistics')}</p><h1 className="mt-1 text-[20px] font-semibold">{tx('Vehicle tracking')}</h1></div>
        <p className="min-w-[200px] flex-1 pb-1 text-[12px] text-muted">{tx('Selecting a vehicle closes the list on the left and opens details on the right. The timeline opens from the bottom.')}</p>
        <label className="flex flex-col gap-1"><span className="label !mb-0">{tx('Search (plate, PO, driver, company)')}</span>
          <span className="flex items-center gap-2 rounded-lg border border-border bg-canvas px-2"><Search size={14} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('e.g. PO-BSR, 34 KRV')} className="w-52 bg-transparent py-2 text-sm outline-none" /></span></label>
        <label className="flex flex-col gap-1"><span className="label !mb-0">{tx('Clock speed')}</span>
          <select value={mult} onChange={(e) => setMult(+e.target.value)} className="input !w-auto !py-1.5"><option value={1}>{tx('Real time')}</option><option value={10}>{tx('10× (presentation)')}</option><option value={60}>{tx('60× (presentation)')}</option></select></label>
        <button onClick={() => setPlaying((p) => !p)} className="btn-ghost !py-2" aria-label={playing ? tx('Pause the clock') : tx('Start the clock')}>{playing ? <Pause size={14} /> : <Play size={14} />}</button>
        <span className="pb-2 text-[11px] text-muted" suppressHydrationWarning>{mult === 1 && playing ? `${tx('Live')} · ` : ''}{fmt(now, true)}</span>
        <Link href="/app/tracking/driver" className="btn-ghost !py-2"><Smartphone size={14} />{tx('Driver app')}</Link>
        <button onClick={() => { setWall(true); setSel(null); }} className="btn-gold !py-2"><Monitor size={14} />{tx('Wall screen')}</button>
      </header>
      <div className="flex min-h-0 flex-1">
        {!selT && (
          <aside className="flex w-[330px] shrink-0 flex-col border-e border-border bg-surface">
            <div className="space-y-2 border-b border-border p-3">
              <div className="flex items-center justify-between"><strong className="text-[13px]">{tx('Trips')} · {tx('{n} vehicles', { n: list.length })}</strong>{anyFilter && <button onClick={clearF} className="text-[12px] font-semibold text-gold">{tx('Remove filters')}</button>}</div>
              <p className="label !mb-0">{tx('Status')}</p>
              <div className="grid grid-cols-2 gap-1.5">{counts.map((c) => (
                <button key={c.k} onClick={() => setStF((s) => (c.on ? s.filter((x) => x !== c.k) : [...s, c.k]))} className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-start text-[12px] ${c.on ? 'font-semibold' : ''}`} style={{ borderColor: c.on ? STC[c.k] : undefined, background: c.on ? STC[c.k] + '22' : undefined }}>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STC[c.k] }} /><span className="flex-1">{c.l}</span><strong>{c.n}</strong></button>))}</div>
              <p className="label !mb-0">{tx('Load type')}</p>
              <div className="flex flex-wrap gap-1.5">{layers.map((l) => (
                <button key={l.k} onClick={() => setLt((s) => ({ ...s, [l.k]: !s[l.k] }))} className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px]" style={{ borderColor: l.on ? LTC[l.k] : undefined, opacity: l.on ? 1 : 0.55 }}>
                  <span className="h-3 w-3 rounded-sm" style={{ background: l.on ? LTC[l.k] : '#94A3B8' }} />{LTL[l.k]} {l.n}</button>))}</div>
              <p className="label !mb-0">{tx('Inspection')}</p>
              <div className="flex gap-1.5">{([['ALL', tx('All'), inspBase.length], ['YES', tx('With inspection'), inspBase.filter((t) => insp[t.code]).length], ['NO', tx('No inspection'), inspBase.filter((t) => !insp[t.code]).length]] as const).map(([k, l, n]) => (
                <button key={k} onClick={() => setInspF(k)} className={`flex-1 rounded-lg border px-2 py-1.5 text-[12px] font-semibold ${inspF === k ? 'border-gold bg-gold text-on-gold' : 'border-border'}`}>{l} {n}</button>))}</div>
              <label className="block"><span className="label">{tx('Trailer type')}</span>
                <select value={trl} onChange={(e) => setTrl(e.target.value)} className="input !py-1.5">{TRL_KEYS.map((k) => <option key={k} value={k}>{k === 'ALL' ? tx('All trailer types') : TRL[k]} ({k === 'ALL' ? trlBase.length : trlBase.filter((t) => tKey(t) === k).length})</option>)}</select></label>
            </div>
            <div className="flex-1 overflow-y-auto">{list.map((t) => (
              <button key={t.code} onClick={() => pick(t.code)} onMouseEnter={() => setHover(t.code)} onMouseLeave={() => setHover(null)} className={`flex w-full flex-col gap-1 border-b border-border/70 px-3.5 py-2.5 text-start ${hover === t.code ? 'bg-surface-2' : ''}`}>
                <span className="flex w-full items-center justify-between gap-2"><strong className="font-mono text-[14px]">{t.vehicle.plate}</strong><Pill s={t.status} /></span>
                <span className="text-[11px] text-muted">{t.code} · {VTL[t.vehicle.type]} · {LTL[t.load_type]}</span>
                <span className="text-[12px]">ETA {fmt(t.eta_system, true)} · ROS {fmt(t.ros)}{t.risk && <span className="ms-1 font-semibold text-warn">· risk</span>}</span>
                <span className="text-[11px] text-muted">{P(t).phase.label} · {P(t).prev ?? t.place} · {t.vehicle.carrier}</span>
              </button>))}
              {!list.length && <p className="p-4 text-sm text-muted">{tx('No vehicles match the filter.')}</p>}
            </div>
          </aside>)}
        {map(false)}
      </div>
    </div>);
}

function Pill({ s }: { s: string }) { return <span className="whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold text-white" style={{ background: STC[s] ?? '#64748B' }}>{STL[s] ?? s}</span>; }
const H = ({ children }: { children: React.ReactNode }) => <h3 className="mt-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{children}</h3>;
const KV = ({ rows }: { rows: [string, React.ReactNode][] }) => <dl className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-1.5 text-[12px]">{rows.map(([k, v]) => <Fragment key={k}><dt className="text-muted">{k}</dt><dd>{v}</dd></Fragment>)}</dl>;

function Timeline({ trips, sel, pos: p, now, right, onPick, hover, setHover }: { trips: LgTrip[]; sel: LgTrip | null; pos: ReturnType<typeof pos> | null; now: number; right: number; onPick: (c: string) => void; hover: string | null; setHover: (c: string | null) => void }) {
  const box = 'absolute bottom-0 start-0 z-20 flex flex-col border-t border-border bg-surface shadow-[0_-10px_28px_rgba(0,0,0,.14)]';
  if (sel && p) {
    const dep = ms(sel.departed), eta = ms(sel.eta_system), etaC = ms(sel.eta_contract), ros = ms(sel.ros);
    const A = dep - 86400000, B = Math.max(eta, etaC, ros, now) + 2 * 86400000, pc = (x: number) => `${Math.max(0, Math.min(100, ((x - A) / (B - A)) * 100))}%`;
    const span = (B - A) / 86400000, step = span > 40 ? 7 : span > 16 ? 3 : span > 8 ? 2 : 1;
    const ticks: number[] = []; for (let d = Math.ceil(A / 86400000); d * 86400000 <= B; d += step) ticks.push(d * 86400000);
    const g = geo(sel), nT = Math.min(now, eta);
    const stops = sel.route.map((r, i) => { const kmI = g.cum[i] * g.k, passed = kmI <= p.km + 1; const tm = passed ? dep + (p.km > 0 ? kmI / p.km : 0) * (nT - dep) : nT + ((kmI - p.km) / Math.max(1, sel.route_km - p.km)) * (eta - nT); return { ...r, i, tm, passed }; });
    return (
      <section className={box} style={{ right, height: DRAWER_H }}>
        <div className="flex flex-wrap items-center gap-4 border-b border-border px-4 py-2 text-[11px] text-muted"><strong className="text-[13px] text-ink">{sel.vehicle.plate} · {sel.code} {tx('timeline')}</strong><span>{tx('Departed')} {fmt(sel.departed, true)} · {tx('System ETA')} {fmt(sel.eta_system, true)} · {tx('Contract ETA')} {fmt(sel.eta_contract, true)} · {tx('Need date')} {fmt(sel.ros)}</span></div>
        <div className="flex-1 overflow-auto px-6 py-2">
          <div className="relative h-[18px]">{ticks.map((d) => <span key={d} className="absolute -translate-x-1/2 whitespace-nowrap text-[11px] text-muted" style={{ left: pc(d) }}>{fmt(d)}</span>)}</div>
          <div className="relative h-[150px] border-t border-border/60">
            <div className="absolute top-[84px] h-1 rounded bg-muted/50" style={{ left: pc(dep), width: `calc(${pc(etaC)} - ${pc(dep)})` }} />
            <div className="absolute top-[46px] h-2 rounded-s bg-[#1D4ED8]" style={{ left: pc(dep), width: `calc(${pc(nT)} - ${pc(dep)})` }} />
            <div className="absolute top-[46px] h-2 rounded-e bg-[#93C5FD]" style={{ left: pc(nT), width: `calc(${pc(eta)} - ${pc(nT)})` }} />
            {stops.map((s) => <div key={s.i}><div title={`${s.n} · ${s.i === 0 ? `${tx('Departed')} ` + fmt(sel.departed, true) : (s.passed ? `${tx('Passed')} ~` : `${tx('Estimated date')} `) + fmt(s.tm, true)}`} className="absolute top-[44px] h-3 w-3 -translate-x-1/2 border-2" style={{ left: pc(s.tm), borderRadius: s.border ? 2 : 999, borderColor: s.border ? '#7C3AED' : '#1D4ED8', background: s.passed ? '#1D4ED8' : 'rgb(var(--c-surface))' }} />
              <span className="absolute -translate-x-1/2 whitespace-nowrap text-[10px]" style={{ left: pc(s.tm), top: s.i % 2 ? 62 : 26, color: s.border ? '#7C3AED' : undefined }}>{s.n}</span></div>)}
            <span className="absolute top-[84px] -translate-x-1/2 text-[10px] font-bold text-[#1D4ED8]" style={{ left: pc(eta) }}>ETA</span>
            {sel.reports.map((r, i) => <span key={i} title={`${fmt(r.ts, true)} · ${r.text}`} className="absolute top-[104px] h-2.5 w-2.5 -translate-x-1/2 cursor-help rounded-full bg-[#0F766E]" style={{ left: pc(ms(r.ts)) }} />)}
            <div className="absolute bottom-2 top-3.5 w-0.5 bg-ink" style={{ left: pc(ros) }} /><span className="absolute top-0 -translate-x-1/2 bg-surface px-1 text-[10px] font-bold" style={{ left: pc(ros) }}>ROS</span>
            <div className="absolute bottom-2 top-3.5 w-0.5 bg-[#C2410C]" style={{ left: pc(now) }} /><span className="absolute bottom-0 -translate-x-1/2 bg-surface px-1 text-[10px] font-bold text-[#C2410C]" style={{ left: pc(now) }}>{tx('Now')}</span>
          </div>
          <p className="flex flex-wrap gap-4 text-[11px] text-muted"><span>{tx('● Filled: passed point · ○ empty: upcoming')}</span><span className="text-[#7C3AED]">{tx('■ Purple: border / ferry')}</span><span>{tx('Dark blue: travelled · light blue: remaining · grey: contract duration')}</span><span className="text-[#0F766E]">● {tx('Green: driver report')} ({sel.reports.length}), {tx('hover over it')}</span></p>
        </div>
      </section>);
  }
  const T0 = now - 20 * 86400000, T1 = now + 30 * 86400000, pc = (x: number) => `${Math.max(0, Math.min(100, ((x - T0) / (T1 - T0)) * 100))}%`;
  const ticks: number[] = []; for (let d = -20; d <= 30; d += 5) ticks.push(now + d * 86400000);
  return (
    <section className={box} style={{ right, height: DRAWER_H }}>
      <div className="flex flex-wrap items-center gap-4 border-b border-border px-4 py-2 text-[11px] text-muted"><strong className="text-[13px] text-ink">{tx('Timeline')} · {tx('{n} trips (filtered)', { n: trips.length })}</strong><span>{tx('Thick bar: departure → system ETA · thin grey: contract duration · black line: need date (ROS) · orange: ROS risk · blue vertical: now')}</span></div>
      <div className="flex px-4"><div className="w-[220px] shrink-0" /><div className="relative h-5 flex-1">{ticks.map((d) => <span key={d} className="absolute -translate-x-1/2 whitespace-nowrap text-[11px] text-muted" style={{ left: pc(d) }}>{d === now ? tx('Today') : fmt(d)}</span>)}</div></div>
      <div className="flex-1 overflow-auto px-4">{trips.map((t) => (
        <button key={t.code} onClick={() => onPick(t.code)} onMouseEnter={() => setHover(t.code)} onMouseLeave={() => setHover(null)} className={`flex h-8 w-full items-center border-b border-border/50 text-start ${hover === t.code ? 'bg-surface-2' : ''}`}>
          <span className="flex w-[220px] shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap text-[12px]"><strong className="font-mono">{t.vehicle.plate}</strong><span className="text-muted">{t.project} · {STL[t.status]}</span></span>
          <span className="relative h-8 flex-1">
            <span className="absolute bottom-0 top-0 w-0.5 bg-[#1D4ED8]/60" style={{ left: pc(now) }} />
            <span className="absolute top-6 h-[3px] rounded bg-muted/50" style={{ left: pc(ms(t.departed)), width: `calc(${pc(ms(t.eta_contract))} - ${pc(ms(t.departed))})` }} />
            <span className="absolute top-[7px] h-3.5 rounded" style={{ left: pc(ms(t.departed)), width: `max(4px, calc(${pc(ms(t.eta_system))} - ${pc(ms(t.departed))}))`, background: t.risk ? '#C2410C' : STC[t.status] }} />
            <span className="absolute top-[3px] h-6 w-0.5 bg-ink" style={{ left: pc(ms(t.ros)) }} />
          </span>
        </button>))}</div>
    </section>);
}

function Panel({ t, p, data, now, tab, setTab, focus, setFocus, insp, onClose, dark }: { t: LgTrip; p: ReturnType<typeof pos>; data: LgData; now: number; tab: Tab; setTab: (t: Tab) => void; focus: boolean; setFocus: (f: boolean) => void; insp: boolean; onClose: () => void; dark: boolean }) {
  const con = data.contracts.find((c) => c.code === t.contract);
  const tpo = t.transport_po;
  const own = t.consignments.filter((c) => c.owner === 'OWN'), third = t.consignments.filter((c) => c.owner !== 'OWN');
  const pj = data.projects.find((x) => x.code === t.project);
  const cr = data.carriers.find((c) => c.code === t.vehicle.carrier_code);
  const prog = Math.round((p.km / t.route_km) * 100);
  const delay = days(t.eta_system, t.eta_contract);
  const tabs: [Tab, string][] = [['ozet', tx('Summary')], ['sozlesme', tx('Contract')], ['yuk', `${tx('Cargo')} (${t.consignments.length})`], ['zincir', tx('Chain')], ['sofor', `${tx('Driver')} (${t.reports.length})`], ['gorev', `${tx('Tasks')} (${t.tasks.length})`], ['not', `${tx('Notes')} (${t.notes.length})`], ['belge', `${tx('Supporting documents')} (${t.documents.length})`], ['olay', tx('Location history')]];
  const rate = con ? (con.rate_basis === 'TRIP' ? `${money(+con.rate)} / ${tx('trip')}` : `${con.rate} €/km`) : '—';
  const pos2 = [...new Set(own.map((c) => c.po!))];
  return (
    <aside className={`absolute bottom-0 end-0 top-0 z-30 flex flex-col border-s border-border shadow-2xl ${dark ? 'bg-[#111A27] text-[#F8FAFC]' : 'bg-surface'}`} style={{ width: PANEL_W }}>
      <div className="space-y-2.5 border-b border-border p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0"><p className="text-[11px] text-muted">{t.code} · {VTL[t.vehicle.type]} · {LTL[t.load_type]}</p><p className="font-mono text-[22px] font-bold">{t.vehicle.plate}</p><p className="text-[12px]">{pj ? `${pj.code} · ${pj.name}` : t.project}</p></div>
          <div className="flex items-center gap-2"><Pill s={t.status} /><button onClick={onClose} aria-label={tx('Close panel')} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border"><X size={16} /></button></div>
        </div>
        <div><div className="h-1.5 rounded bg-border"><div className="h-1.5 rounded bg-[#1D4ED8]" style={{ width: `${prog}%` }} /></div>
          <p className="mt-1 flex justify-between text-[11px] text-muted"><span>{t.origin}</span><span>{tx('{n}%', { n: prog })} · {tx('{n} km left', { n: Math.round(t.route_km - p.km).toLocaleString(uiLocale()) })}</span><span>{t.destination}</span></p></div>
        <div className="flex flex-wrap items-center gap-2"><button onClick={() => setFocus(!focus)} className={focus ? 'btn-gold !px-3 !py-1.5 text-[12px]' : 'btn-ghost !px-3 !py-1.5 text-[12px]'}>{focus ? tx('Focus on: vehicle centred') : tx('Focus on vehicle')}</button><span className="text-[11px] text-muted">{tx('Last position')}: {ago(t.last_ping, now)} · {SRC[t.last_src]}</span></div>
        <p className="rounded-lg border border-border px-3 py-2 text-[12px]"><span className="font-semibold">{p.phase.label}</span>{p.phase.left ? ` · ${p.phase.left}` : ''}{p.speed ? ` · ${p.speed} ${tx('km/h')}` : ''}<span className="block text-[11px] text-muted">{tx('Driving rule')}: {isTeam(t) ? tx('two drivers, 4.5 h driving / 45 min break, 9 h rest') : tx('single driver, 4.5 h driving / 45 min break, at most 9 h driving per day, 11 h rest')}{t.load_type === 'OOG' ? ` · ${tx('oversize convoy ~32 km/h')}` : ''}</span></p>
        {t.risk && <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[12px] font-medium text-warn">{tx('ETA ({eta}) is {n} days past the need date ({ros}). An expediting task is open.', { eta: fmt(t.eta_system), ros: fmt(t.ros), n: Math.max(1, days(t.eta_system, t.ros)) })}</p>}
      </div>
      <nav className="flex shrink-0 gap-0.5 overflow-x-auto border-b border-border px-2">{tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`shrink-0 border-b-2 px-2.5 py-2.5 text-[12px] font-semibold ${tab === k ? 'border-gold text-gold' : 'border-transparent text-muted'}`}>{l}</button>)}</nav>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {tab === 'ozet' && <>
          <div className="grid grid-cols-2 gap-2 text-[12px]">
            <Box l={tx('Departed')} v={fmt(t.departed, true)} /><Box l={tx('Estimated arrival (ETA)')} v={fmt(t.eta_system, true)} hi />
            <Box l={tx('Contract ETA / carrier ETA')} v={`${fmt(t.eta_contract, true)} / ${fmt(t.eta_carrier, true)}`} small /><Box l={tx('Need date (ROS) · variance')} v={`${fmt(t.ros)} · ${delay > 0 ? `+${delay} ${tx('days')}` : delay < 0 ? `${delay} ${tx('days (early)')}` : tx('on plan')}`} small />
          </div>
          <H>{tx('Transport contract')}</H>
          <div className="space-y-2 rounded-lg border border-border p-3"><KV rows={con ? [[tx('Contract'), `${con.code} · ${con.status}`], [tx('Carrier'), t.vehicle.carrier], [tx('Agreed rate'), rate], [tx('Validity'), `${fmtY(con.valid_from)} – ${fmtY(con.valid_to)}`], [tx('Detention / penalty'), `${con.detention_per_day} € / ${con.penalty_per_day} € ${tx('per day')}`], [tx('This trip (transport PO)'), tpo ? `${tpo.code} · ${money(tpo.amount)}` : '—']] : [[tx('Contract'), '—']]} />
            <button onClick={() => setTab('sozlesme')} className="btn-ghost !px-3 !py-1 text-[12px]"><FileText size={13} />{tx('Full contract')}</button></div>
          <H>{tx('Position')}</H>
          <KV rows={[[tx('Currently'), p.prev && p.next && p.prev !== p.next ? `${p.prev} → ${p.next}` : t.place], [tx('Coordinates'), `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`], [tx('Itinerary'), t.corridor_name], [tx('Travelled'), `${Math.round(p.km).toLocaleString(uiLocale())} km`], [tx('Destination site'), pj ? `${pj.city}, ${pj.country}` : t.destination]]} />
          <H>{tx('Vehicle and company')}</H>
          <KV rows={[[tx('Plate'), t.vehicle.plate], [tx('Vehicle type'), VTL[t.vehicle.type]], [tx('Model / year'), `${t.vehicle.model} · ${t.vehicle.year}`], [tx('Trailer'), t.trailer ? `${t.trailer.plate} · ${t.trailer.model}` : tx('None (truck)')],
            [tx('Trailer type'), t.trailer ? `${TRL[t.trailer.type]} · ${t.trailer.length_m} m · ${t.trailer.axles} ${tx('axles')} · ${t.trailer.payload_t} t` : '—'], [tx('Carrier company'), `${t.vehicle.carrier}${cr ? ` (${cr.country})` : ''}`], [tx('Company owner'), t.vehicle.owner], [tx('Company phone'), cr?.phone ?? '—'],
            [tx('GPS device'), t.vehicle.gps || tx('None: driver app')], [tx('Total cargo'), `${kg(t.consignments.reduce((a, c) => a + c.weight_kg, 0))} · ${tx('{n} cargo items', { n: t.consignments.length })}`], [tx('Inspection'), insp ? tx('Yes: inspection waiver (IRN) required') : tx('None')]]} />
          {t.oog && <><H>{tx('Out-of-gauge cargo')}</H><div className="rounded-lg border border-warn/40 bg-warn/10 p-3"><KV rows={[[tx('Permit no.'), t.oog.permit], [tx('Escort'), t.oog.escort], [tx('Route survey'), t.oog.survey], [tx('Max speed'), `${t.oog.max_speed_kmh} ${tx('km/h')}`], [tx('Dimensions (W×H×L)'), `${t.oog.width_m} × ${t.oog.height_m} × ${t.oog.length_m} m`]]} /></div></>}
        </>}
        {tab === 'sozlesme' && <>
          <H>{tx('Framework contract')}</H>
          {con ? <div className="rounded-lg border border-border p-3"><KV rows={[[tx('Contract'), `${con.code} · ${con.status}`], [tx('Carrier'), t.vehicle.carrier], [tx('Lane'), con.lane], [tx('Validity'), `${fmtY(con.valid_from)} – ${fmtY(con.valid_to)}`], [tx('Agreed rate'), rate], [tx('Out-of-gauge surcharge'), con.oog_surcharge], [tx('Detention'), `${con.detention_per_day} € / ${tx('day')} (${tx('{n} days free', { n: con.free_days_unloading })})`], [tx('Delay penalty'), `${con.penalty_per_day} € / ${tx('day')}`], [tx('Insurance'), con.insurance], [tx('Signature'), con.signed_by]]} /></div> : <p className="text-sm text-muted">{tx('No contract.')}</p>}
          <H>{tx("This trip's transport PO (call-off)")}</H>
          {tpo && <div className="space-y-1 text-[12px]"><p className="font-semibold">{tpo.code} · {fmt(tpo.date)} · {money(tpo.amount)}</p><p className="text-muted">{tpo.basis}</p><p className="text-muted">{tx('WPS split')}: {(tpo.wps_split ?? []).map((x: any) => `${x.wps} ${WPS_NAME[x.wps] ?? ''}: ${tx('{n}%', { n: x.share })}`).join(' · ')}</p></div>}
          <H>{tx('Tender behind the contract')}</H>
          {con && <div className="space-y-1.5 text-[12px]"><p><strong>{tx('Transport MR')}</strong> {con.tmr?.code} · {fmt(con.tmr?.date)} · {con.tmr?.scope}</p><p><strong>{tx('Transport RFQ')}</strong> {con.trfq?.code} · {fmt(con.trfq?.date)}</p>
            {(con.trfq?.quotes ?? []).map((x: any) => <div key={x.carrier} className={`flex justify-between rounded-md border px-2 py-1.5 ${x.winner ? 'border-ok/50 bg-ok/10' : 'border-border'}`}><span>{x.carrier}</span><strong>{x.basis === 'TRIP' ? `${money(x.rate)} / ${tx('trip')}` : `${x.rate} €/km`}</strong></div>)}</div>}
        </>}
        {tab === 'yuk' && <>
          <H>{tx('Our cargo')}</H>
          {own.map((c, i) => <div key={i} className="space-y-0.5 rounded-lg border border-border p-3 text-[12px]"><p className="font-semibold">{c.desc}</p><p className="text-muted">{c.item} · {c.qty?.toLocaleString(uiLocale())} {c.uom} · {kg(c.weight_kg)} · {c.volume_m3} m³</p>
            <p>PO <Link href={`/app/orders?q=${c.po}`} className="text-gold">{c.po}</Link> / {c.po_line} · {c.mr}</p><p className="text-muted">{c.supplier}</p><p className="text-muted">WPS {c.wps} {WPS_NAME[c.wps ?? ''] ?? ''} · {tx('package')} {c.package}</p>
            {c.hu && <p className="text-warn">{c.hu.mark}: {c.hu.l_m} × {c.hu.w_m} × {c.hu.h_m} m, {kg(c.hu.weight_kg)}, {tx('centre of gravity')} {c.hu.cog}</p>}</div>)}
          {third.length > 0 && <><H>{tx('Third-party cargo on the same vehicle')}</H>
            <p className="text-[12px] text-muted">{tx('Our share: {n}% by weight; we pay freight in the same proportion.', { n: Math.round((own.reduce((a, c) => a + c.weight_kg, 0) / t.consignments.reduce((a, c) => a + c.weight_kg, 0)) * 100) })}</p>
            {third.map((c, i) => <div key={i} className="flex justify-between gap-2 rounded-lg border border-dashed border-muted/60 p-3 text-[12px]"><span><strong>{c.third_party}</strong><br />{c.pickup} → {c.drop}</span><span className="text-end text-muted">{kg(c.weight_kg)}<br />{c.volume_m3} m³</span></div>)}</>}
        </>}
        {tab === 'zincir' && <>
          <H>{tx('Material chain: MR → RFQ → PO → Shipment')}</H>
          {pos2.map((code) => { const po = data.chain[code], mr = po && data.chain[po.mr], rfq = po && data.chain[po.rfq], sh = own.find((c) => c.po === code)?.shipment, shp = sh && data.chain[sh];
            if (!po) return <p key={code} className="text-sm text-muted">{tx('Chain for {code} not found.', { code })}</p>;
            return (<div key={code} className="space-y-2 rounded-lg border border-border p-3 text-[12px]">
              <p><strong>{mr?.code}</strong> · {fmt(mr?.date)} · {mr?.requester}<br /><span className="text-muted">WPS {mr?.wps} {mr?.wps_name} · {tx('{n} lines', { n: mr?.lines?.length })} · {mr?.approvals}</span></p>
              <div className="space-y-1 border-s-2 border-border ps-2.5"><p><strong>{rfq?.code}</strong> · {tx('opening')} {fmt(rfq?.date)} · {tx('closes')} {fmt(rfq?.close)}</p>
                {(rfq?.quotes ?? []).map((x: any, i: number) => <div key={i} className={`grid grid-cols-[1fr_auto] gap-x-2 rounded-md border px-2 py-1 ${x.winner ? 'border-ok/50 bg-ok/10' : 'border-border'}`}><span>{x.supplier}</span><strong>{money(x.total)}</strong><span className="text-muted">{tx('Lead time')} {x.lead_weeks} {tx('wk')}</span><span className="text-muted">{tx('Technical')}: {x.tech}</span></div>)}</div>
              <div className="space-y-0.5 border-s-2 border-[#1D4ED8] ps-2.5"><p><strong>{po.code}</strong> · {fmt(po.date)} · {money(po.total)}</p><p>{po.supplier} · {po.incoterm}</p><p className="text-muted">{tx('Payment')}: {po.payment} · {tx('Inspection')}: {po.inspection ? tx('Present') : tx('None')}</p>
                {(po.lines ?? []).map((l: any) => <p key={l.no} className="text-muted">{l.no} · {l.desc} · {Number(l.qty).toLocaleString(uiLocale())} {l.uom} · ROS {fmt(l.ros)}</p>)}</div>
              {shp && <div className="border-s-2 border-[#0F766E] ps-2.5"><strong>{shp.code}</strong> · {shp.packing_list} · {shp.cmr}<br /><span className="text-muted">{(shp.docs ?? []).join(', ')}</span></div>}
            </div>); })}
          <p className="text-[11px] text-muted">{tx('For now this demo chain lives in the logistics module’s own records; linking it to the real MR/RFQ/PO records is the next step.')}</p>
        </>}
        {tab === 'sofor' && <>
          <KV rows={[[tx('Driver'), t.driver.name], [tx('Phone'), t.driver.phone], [tx('Licence'), `${t.driver.licence} · ${t.driver.src_licence}`], [tx('Language'), t.driver.languages], [tx('Experience'), tx('{n} years', { n: t.driver.experience_y })], [tx('Co-driver'), t.co_driver || '—']]} />
          <H>{tx("Driver's trip reports")}</H>
          {t.reports.slice().reverse().map((r, i) => <div key={i} className="grid grid-cols-[92px_1fr] gap-2 border-b border-border/60 py-2 text-[12px]"><span className="text-muted">{fmt(r.ts, true)}<br /><strong className="text-ink">{RK[r.kind] ?? r.kind}</strong></span><span>{r.text}</span></div>)}
        </>}
        {tab === 'gorev' && t.tasks.map((k) => <div key={k.key} className="space-y-1 rounded-lg border border-border p-3 text-[12px]"><div className="flex justify-between gap-2"><span className="font-semibold text-gold">{k.key}</span><span className={`pill ${k.status === 'Done' ? 'border-ok/50 text-ok' : k.status === 'In Progress' ? 'border-gold/60 text-gold' : 'border-border text-muted'}`}>{({ 'To Do': tx('To do'), 'In Progress': tx('Under way'), Done: tx('Finished off') } as any)[k.status] ?? k.status}</span></div><p>{k.title}</p><p className="text-muted">{k.assignee} · {tx('due')} {fmt(k.due)} · {tx('priority')} {prioLabel(k.priority?.toLowerCase())}</p></div>)}
        {tab === 'not' && t.notes.slice().reverse().map((n, i) => <div key={i} className="space-y-1 rounded-lg border border-warn/30 bg-warn/5 p-3 text-[12px]"><p className="text-muted">{n.author} · {fmt(n.ts, true)}</p><p>{n.text}</p></div>)}
        {tab === 'belge' && t.documents.map((d) => <div key={d} className="flex items-center gap-2 rounded-lg border border-border p-3 text-[12px]"><FileText size={15} className="text-muted" />{d}</div>)}
        {tab === 'olay' && <>
          <Link href={`/app/tracking/history?t=${t.code}`} className="btn-gold w-full justify-center"><Route size={15} />{tx('Open route and stop history')}</Link>
          <p className="text-[12px] text-muted">{tx('Places passed since departure, where and how long the vehicle stopped (break, rest, border, ferry) and positions from all devices, on the map.')}</p>
          <H>{tx('Trackers on this trip')}</H>
          {t.trackers.length ? t.trackers.map((k) => <div key={k.code} className="space-y-0.5 rounded-lg border border-border p-3 text-[12px]"><p className="flex justify-between gap-2"><strong>{k.label}</strong><span className="pill border-border text-muted">{TRK[k.kind]}</span></p><p className="text-muted">{k.provider} · {k.serial} · {tx('every {n} min', { n: k.poll_minutes })}</p><p className="text-muted">{tx('Last reading')}: {fmt(k.last_fetch, true)}</p></div>) : <p className="text-[12px] text-muted">{tx('No device defined.')}</p>}
          <Link href="/app/tracking/devices" className="text-[12px] font-semibold text-gold">{tx('Manage trackers →')}</Link>
        </>}
      </div>
    </aside>);
}
function Box({ l, v, hi, small }: { l: string; v: string; hi?: boolean; small?: boolean }) {
  return <div className={`rounded-lg border p-2.5 ${hi ? 'border-gold/50 bg-gold/10' : 'border-border'}`}><p className="text-[11px] text-muted">{l}</p><p className={small ? 'font-semibold' : 'text-[14px] font-bold'}>{v}</p></div>;
}
