'use client';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MlMap } from 'maplibre-gl';
import { Monitor, X, Search, Pause, Play, ChevronUp, ChevronDown, Smartphone, FileText, Route } from 'lucide-react';
import type { LgData, LgTrip } from '@/lib/lojistik';
import { WPS_NAME } from '@/lib/lojistik';
import type { MapPoint, MapRoute } from './MapView';
import { SEED_NOW, STL, STC, VTL, LTL, LTC, TRL, SRC, RK, stKey, fmt, fmtY, ms, money, kg, ago, days, geo, pos, isExc, isTeam, TRK, type Geo } from './calc';

const MapView = dynamic(() => import('./MapView'), { ssr: false, loading: () => <div className="absolute inset-0 flex items-center justify-center text-sm text-muted">Harita yükleniyor…</div> });

const PANEL_W = 440, DRAWER_H = 330;
type Tab = 'ozet' | 'sozlesme' | 'yuk' | 'zincir' | 'sofor' | 'gorev' | 'not' | 'belge' | 'olay';
const STATUS_KEYS: [string, string][] = [['IN_TRANSIT', 'Yolda'], ['DELAYED', 'Gecikmede'], ['BORDER', 'Sınır/Gümrük'], ['ON_FERRY', 'Feribotta'], ['LOADING', 'Yükleniyor'], ['ARRIVED', 'Şantiyede']];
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
  const hoverT = useRef<ReturnType<typeof setTimeout>>();
  const tour = useRef(0);

  // Saat: varsayılan gerçek zaman (1×). Sunum için 10× / 60× seçilebilir; durdurulunca konumlar donar.
  useEffect(() => { anchor.current = { real: Date.now(), sim: now }; }, [mult, playing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const id = setInterval(() => { setTick((x) => x + 1); if (playing) setNow(anchor.current.sim + (Date.now() - anchor.current.real) * mult); }, 1000); return () => clearInterval(id); }, [playing, mult]);
  const byCode = useMemo(() => Object.fromEntries(data.trips.map((t) => [t.code, t])) as Record<string, LgTrip>, [data]);

  // Duvar ekranı: her 8 sn'de sorunlu bir araca odaklan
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

  // Harita verisi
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
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1"><dt className="text-muted">Çıkış</dt><dd>{fmt(hovT.departed, true)}</dd><dt className="text-muted">ETA</dt><dd className="font-semibold">{fmt(hovT.eta_system, true)}</dd><dt className="text-muted">Konum</dt><dd>{(() => { const p = P(hovT); return p.prev && p.next && p.prev !== p.next ? `${p.prev} → ${p.next}` : hovT.place; })()}</dd></dl>
            {(() => { const ph = P(hovT); return <p className="text-[11px]"><span className="font-semibold">{ph.phase.label}</span>{ph.phase.left ? ` · ${ph.phase.left}` : ''}{ph.speed ? ` · ${ph.speed} km/sa` : ''}</p>; })()}
            {hovT.risk && <p className="rounded-md border border-warn/40 bg-warn/10 px-2 py-1 text-[11px] font-medium text-warn">İhtiyaç tarihi riski</p>}
            <button onClick={() => pick(hovT.code)} className="btn-gold !px-3 !py-1.5 text-[12px]">Daha fazla göster</button>
          </div>
        </div>)}
      {!wall && (
        <button onClick={() => setGOpen((o) => !o)} className="absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full bg-ink px-4 py-2 text-[12px] font-semibold text-canvas shadow-lg" style={{ bottom: gOpen ? DRAWER_H + 8 : 12, marginLeft: selT ? -PANEL_W / 2 : 0 }}>
          {gOpen ? <>Zaman çizelgesini kapat <ChevronDown size={14} /></> : <>Zaman çizelgesi <ChevronUp size={14} /></>}</button>)}
      {!wall && gOpen && <Timeline trips={list} sel={selT} pos={selPos} now={now} right={selT ? PANEL_W : 0} onPick={pick} hover={hover} setHover={setHover} />}
      {selT && <Panel t={selT} p={selPos!} data={data} now={now} tab={tab} setTab={setTab} focus={focus} setFocus={setFocus} insp={insp[selT.code]} onClose={() => { setSel(null); setFocus(false); }} dark={dark} />}
    </div>);

  if (wall) return (
    <div className="flex h-screen flex-col bg-[#0B121C] text-[#F8FAFC]">
      <header className="flex flex-wrap items-center gap-4 px-6 py-3">
        <div><p className="text-[11px] tracking-[0.18em] text-[#94A3B8]">SOPS008XA · LOJİSTİK KONTROL ODASI</p><h1 className="text-[20px] font-semibold">Duvar ekranı</h1></div>
        <p className="flex-1 text-[12px] text-[#94A3B8]">Filtreler korunur. Her 8 saniyede bir sorunlu araca otomatik odaklanır.</p>
        <span className="text-[14px] font-semibold">{fmt(now, true)}</span>
        <button onClick={() => { setWall(false); setSel(null); }} className="rounded-lg bg-[#F8FAFC] px-4 py-2 text-[12px] font-semibold text-[#0F172A]">Normal görünüme dön</button>
      </header>
      <div className="grid grid-cols-2 gap-2.5 px-6 pb-3 sm:grid-cols-4 xl:grid-cols-7">
        {([['Aktif sefer', kpi.total], ['Yolda', kpi.moving], ['ROS riski', kpi.risk], ['Gabari dışı', kpi.oog], ['Parsiyel', kpi.ltl], ['Bizim yükümüz', kpi.tons], ['Navlun', kpi.freight]] as [string, any][]).map(([l, v]) => (
          <div key={l} className="rounded-xl border border-[#23324A] bg-[#152131] px-4 py-2.5"><p className="text-[11px] text-[#94A3B8]">{l}</p><p className={`text-[24px] font-bold ${l === 'ROS riski' ? 'text-[#FDBA74]' : ''}`}>{v}</p></div>))}
      </div>
      <div className="flex min-h-0 flex-1 gap-3 px-6 pb-6">
        <div className="relative flex min-w-0 flex-1 overflow-hidden rounded-xl border border-[#23324A]">{map(true)}</div>
        <aside className="hidden w-[340px] shrink-0 flex-col rounded-xl border border-[#23324A] bg-[#111A27] lg:flex">
          <p className="border-b border-[#23324A] px-4 py-3 text-[14px] font-semibold">Şoför bildirimleri · canlı</p>
          <div className="flex-1 overflow-y-auto px-4">{feed.map((f, i) => <div key={i} className="border-b border-[#1E2B3D] py-2.5"><p className="text-[11px] font-semibold text-[#7DD3FC]">{f.plate} · {f.proj} · {fmt(f.ts, true)}</p><p className="text-[12px] text-[#E2E8F0]">{f.text}</p></div>)}</div>
        </aside>
      </div>
    </div>);

  return (
    <div className="flex h-screen min-w-0 flex-col">
      <header className="flex flex-wrap items-end gap-3 border-b border-border px-5 py-3">
        <div className="me-2"><p className="kicker">Tedarik zinciri · lojistik</p><h1 className="mt-1 text-[20px] font-semibold">Araç takibi</h1></div>
        <p className="min-w-[200px] flex-1 pb-1 text-[12px] text-muted">Araç seçilince sol liste kapanır, sağda detay açılır. Zaman çizelgesi alttan açılır.</p>
        <label className="flex flex-col gap-1"><span className="label !mb-0">Ara (plaka, PO, şoför, firma)</span>
          <span className="flex items-center gap-2 rounded-lg border border-border bg-canvas px-2"><Search size={14} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ör. PO-BSR, 34 KRV" className="w-52 bg-transparent py-2 text-sm outline-none" /></span></label>
        <label className="flex flex-col gap-1"><span className="label !mb-0">Saat hızı</span>
          <select value={mult} onChange={(e) => setMult(+e.target.value)} className="input !w-auto !py-1.5"><option value={1}>Gerçek zaman</option><option value={10}>10× (sunum)</option><option value={60}>60× (sunum)</option></select></label>
        <button onClick={() => setPlaying((p) => !p)} className="btn-ghost !py-2" aria-label={playing ? 'Saati durdur' : 'Saati başlat'}>{playing ? <Pause size={14} /> : <Play size={14} />}</button>
        <span className="pb-2 text-[11px] text-muted" suppressHydrationWarning>{mult === 1 && playing ? 'Canlı · ' : ''}{fmt(now, true)}</span>
        <Link href="/app/lojistik/sofor" className="btn-ghost !py-2"><Smartphone size={14} />Şoför uygulaması</Link>
        <button onClick={() => { setWall(true); setSel(null); }} className="btn-gold !py-2"><Monitor size={14} />Duvar ekranı</button>
      </header>
      <div className="flex min-h-0 flex-1">
        {!selT && (
          <aside className="flex w-[330px] shrink-0 flex-col border-e border-border bg-surface">
            <div className="space-y-2 border-b border-border p-3">
              <div className="flex items-center justify-between"><strong className="text-[13px]">Seferler · {list.length} araç</strong>{anyFilter && <button onClick={clearF} className="text-[12px] font-semibold text-gold">Filtreleri temizle</button>}</div>
              <p className="label !mb-0">Durum</p>
              <div className="grid grid-cols-2 gap-1.5">{counts.map((c) => (
                <button key={c.k} onClick={() => setStF((s) => (c.on ? s.filter((x) => x !== c.k) : [...s, c.k]))} className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-start text-[12px] ${c.on ? 'font-semibold' : ''}`} style={{ borderColor: c.on ? STC[c.k] : undefined, background: c.on ? STC[c.k] + '22' : undefined }}>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STC[c.k] }} /><span className="flex-1">{c.l}</span><strong>{c.n}</strong></button>))}</div>
              <p className="label !mb-0">Yük tipi</p>
              <div className="flex flex-wrap gap-1.5">{layers.map((l) => (
                <button key={l.k} onClick={() => setLt((s) => ({ ...s, [l.k]: !s[l.k] }))} className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px]" style={{ borderColor: l.on ? LTC[l.k] : undefined, opacity: l.on ? 1 : 0.55 }}>
                  <span className="h-3 w-3 rounded-sm" style={{ background: l.on ? LTC[l.k] : '#94A3B8' }} />{LTL[l.k]} {l.n}</button>))}</div>
              <p className="label !mb-0">Muayene</p>
              <div className="flex gap-1.5">{([['ALL', 'Tümü', inspBase.length], ['YES', 'Muayeneli', inspBase.filter((t) => insp[t.code]).length], ['NO', 'Muayenesiz', inspBase.filter((t) => !insp[t.code]).length]] as const).map(([k, l, n]) => (
                <button key={k} onClick={() => setInspF(k)} className={`flex-1 rounded-lg border px-2 py-1.5 text-[12px] font-semibold ${inspF === k ? 'border-gold bg-gold text-on-gold' : 'border-border'}`}>{l} {n}</button>))}</div>
              <label className="block"><span className="label">Dorse tipi</span>
                <select value={trl} onChange={(e) => setTrl(e.target.value)} className="input !py-1.5">{TRL_KEYS.map((k) => <option key={k} value={k}>{k === 'ALL' ? 'Tüm dorse tipleri' : TRL[k]} ({k === 'ALL' ? trlBase.length : trlBase.filter((t) => tKey(t) === k).length})</option>)}</select></label>
            </div>
            <div className="flex-1 overflow-y-auto">{list.map((t) => (
              <button key={t.code} onClick={() => pick(t.code)} onMouseEnter={() => setHover(t.code)} onMouseLeave={() => setHover(null)} className={`flex w-full flex-col gap-1 border-b border-border/70 px-3.5 py-2.5 text-start ${hover === t.code ? 'bg-surface-2' : ''}`}>
                <span className="flex w-full items-center justify-between gap-2"><strong className="font-mono text-[14px]">{t.vehicle.plate}</strong><Pill s={t.status} /></span>
                <span className="text-[11px] text-muted">{t.code} · {VTL[t.vehicle.type]} · {LTL[t.load_type]}</span>
                <span className="text-[12px]">ETA {fmt(t.eta_system, true)} · ROS {fmt(t.ros)}{t.risk && <span className="ms-1 font-semibold text-warn">· risk</span>}</span>
                <span className="text-[11px] text-muted">{P(t).phase.label} · {P(t).prev ?? t.place} · {t.vehicle.carrier}</span>
              </button>))}
              {!list.length && <p className="p-4 text-sm text-muted">Filtreye uyan araç yok.</p>}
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
        <div className="flex flex-wrap items-center gap-4 border-b border-border px-4 py-2 text-[11px] text-muted"><strong className="text-[13px] text-ink">{sel.vehicle.plate} · {sel.code} zaman çizelgesi</strong><span>Çıkış {fmt(sel.departed, true)} · Sistem ETA {fmt(sel.eta_system, true)} · Sözleşme ETA {fmt(sel.eta_contract, true)} · İhtiyaç tarihi {fmt(sel.ros)}</span></div>
        <div className="flex-1 overflow-auto px-6 py-2">
          <div className="relative h-[18px]">{ticks.map((d) => <span key={d} className="absolute -translate-x-1/2 whitespace-nowrap text-[11px] text-muted" style={{ left: pc(d) }}>{fmt(d)}</span>)}</div>
          <div className="relative h-[150px] border-t border-border/60">
            <div className="absolute top-[84px] h-1 rounded bg-muted/50" style={{ left: pc(dep), width: `calc(${pc(etaC)} - ${pc(dep)})` }} />
            <div className="absolute top-[46px] h-2 rounded-s bg-[#1D4ED8]" style={{ left: pc(dep), width: `calc(${pc(nT)} - ${pc(dep)})` }} />
            <div className="absolute top-[46px] h-2 rounded-e bg-[#93C5FD]" style={{ left: pc(nT), width: `calc(${pc(eta)} - ${pc(nT)})` }} />
            {stops.map((s) => <div key={s.i}><div title={`${s.n} · ${s.i === 0 ? 'Çıkış ' + fmt(sel.departed, true) : (s.passed ? 'Geçti ~' : 'Tahmini ') + fmt(s.tm, true)}`} className="absolute top-[44px] h-3 w-3 -translate-x-1/2 border-2" style={{ left: pc(s.tm), borderRadius: s.border ? 2 : 999, borderColor: s.border ? '#7C3AED' : '#1D4ED8', background: s.passed ? '#1D4ED8' : 'rgb(var(--c-surface))' }} />
              <span className="absolute -translate-x-1/2 whitespace-nowrap text-[10px]" style={{ left: pc(s.tm), top: s.i % 2 ? 62 : 26, color: s.border ? '#7C3AED' : undefined }}>{s.n}</span></div>)}
            <span className="absolute top-[84px] -translate-x-1/2 text-[10px] font-bold text-[#1D4ED8]" style={{ left: pc(eta) }}>ETA</span>
            {sel.reports.map((r, i) => <span key={i} title={`${fmt(r.ts, true)} · ${r.text}`} className="absolute top-[104px] h-2.5 w-2.5 -translate-x-1/2 cursor-help rounded-full bg-[#0F766E]" style={{ left: pc(ms(r.ts)) }} />)}
            <div className="absolute bottom-2 top-3.5 w-0.5 bg-ink" style={{ left: pc(ros) }} /><span className="absolute top-0 -translate-x-1/2 bg-surface px-1 text-[10px] font-bold" style={{ left: pc(ros) }}>ROS</span>
            <div className="absolute bottom-2 top-3.5 w-0.5 bg-[#C2410C]" style={{ left: pc(now) }} /><span className="absolute bottom-0 -translate-x-1/2 bg-surface px-1 text-[10px] font-bold text-[#C2410C]" style={{ left: pc(now) }}>Şimdi</span>
          </div>
          <p className="flex flex-wrap gap-4 text-[11px] text-muted"><span>● Dolu: geçilen nokta · ○ boş: sıradaki</span><span className="text-[#7C3AED]">■ Mor: sınır / feribot</span><span>Koyu mavi: gidilen · açık mavi: kalan · gri: sözleşme süresi</span><span className="text-[#0F766E]">● Yeşil: şoför bildirimi ({sel.reports.length}), üzerine gel</span></p>
        </div>
      </section>);
  }
  const T0 = now - 20 * 86400000, T1 = now + 30 * 86400000, pc = (x: number) => `${Math.max(0, Math.min(100, ((x - T0) / (T1 - T0)) * 100))}%`;
  const ticks: number[] = []; for (let d = -20; d <= 30; d += 5) ticks.push(now + d * 86400000);
  return (
    <section className={box} style={{ right, height: DRAWER_H }}>
      <div className="flex flex-wrap items-center gap-4 border-b border-border px-4 py-2 text-[11px] text-muted"><strong className="text-[13px] text-ink">Zaman çizelgesi · {trips.length} sefer (filtreye göre)</strong><span>Kalın çubuk: çıkış → sistem ETA · ince gri: sözleşme süresi · siyah çizgi: ihtiyaç tarihi (ROS) · turuncu: ROS riski · mavi dikey: şimdi</span></div>
      <div className="flex px-4"><div className="w-[220px] shrink-0" /><div className="relative h-5 flex-1">{ticks.map((d) => <span key={d} className="absolute -translate-x-1/2 whitespace-nowrap text-[11px] text-muted" style={{ left: pc(d) }}>{d === now ? "Bugün" : fmt(d)}</span>)}</div></div>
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
  const tabs: [Tab, string][] = [['ozet', 'Özet'], ['sozlesme', 'Sözleşme'], ['yuk', `Yük (${t.consignments.length})`], ['zincir', 'Zincir'], ['sofor', `Şoför (${t.reports.length})`], ['gorev', `Görevler (${t.tasks.length})`], ['not', `Notlar (${t.notes.length})`], ['belge', `Belgeler (${t.documents.length})`], ['olay', `Konum geçmişi`]];
  const rate = con ? (con.rate_basis === 'TRIP' ? `${money(+con.rate)} / sefer` : `${con.rate} €/km`) : '—';
  const pos2 = [...new Set(own.map((c) => c.po!))];
  return (
    <aside className={`absolute bottom-0 end-0 top-0 z-30 flex flex-col border-s border-border shadow-2xl ${dark ? 'bg-[#111A27] text-[#F8FAFC]' : 'bg-surface'}`} style={{ width: PANEL_W }}>
      <div className="space-y-2.5 border-b border-border p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0"><p className="text-[11px] text-muted">{t.code} · {VTL[t.vehicle.type]} · {LTL[t.load_type]}</p><p className="font-mono text-[22px] font-bold">{t.vehicle.plate}</p><p className="text-[12px]">{pj ? `${pj.code} · ${pj.name}` : t.project}</p></div>
          <div className="flex items-center gap-2"><Pill s={t.status} /><button onClick={onClose} aria-label="Paneli kapat" className="flex h-9 w-9 items-center justify-center rounded-lg border border-border"><X size={16} /></button></div>
        </div>
        <div><div className="h-1.5 rounded bg-border"><div className="h-1.5 rounded bg-[#1D4ED8]" style={{ width: `${prog}%` }} /></div>
          <p className="mt-1 flex justify-between text-[11px] text-muted"><span>{t.origin}</span><span>%{prog} · {Math.round(t.route_km - p.km).toLocaleString('tr-TR')} km kaldı</span><span>{t.destination}</span></p></div>
        <div className="flex flex-wrap items-center gap-2"><button onClick={() => setFocus(!focus)} className={focus ? 'btn-gold !px-3 !py-1.5 text-[12px]' : 'btn-ghost !px-3 !py-1.5 text-[12px]'}>{focus ? 'Odak açık: araç ortada' : 'Aracı odakla'}</button><span className="text-[11px] text-muted">Son konum: {ago(t.last_ping, now)} · {SRC[t.last_src]}</span></div>
        <p className="rounded-lg border border-border px-3 py-2 text-[12px]"><span className="font-semibold">{p.phase.label}</span>{p.phase.left ? ` · ${p.phase.left}` : ''}{p.speed ? ` · ${p.speed} km/sa` : ''}<span className="block text-[11px] text-muted">Sürüş kuralı: {isTeam(t) ? 'çift şoför, 4,5 sa sürüş / 45 dk mola, 9 sa dinlenme' : 'tek şoför, 4,5 sa sürüş / 45 dk mola, günde en çok 9 sa sürüş, 11 sa dinlenme'}{t.load_type === 'OOG' ? ' · gabari konvoyu ~32 km/sa' : ''}</span></p>
        {t.risk && <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[12px] font-medium text-warn">ETA ({fmt(t.eta_system)}) ihtiyaç tarihini ({fmt(t.ros)}) {Math.max(1, days(t.eta_system, t.ros))} gün aşıyor. Expediting görevi açık.</p>}
      </div>
      <nav className="flex shrink-0 gap-0.5 overflow-x-auto border-b border-border px-2">{tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`shrink-0 border-b-2 px-2.5 py-2.5 text-[12px] font-semibold ${tab === k ? 'border-gold text-gold' : 'border-transparent text-muted'}`}>{l}</button>)}</nav>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {tab === 'ozet' && <>
          <div className="grid grid-cols-2 gap-2 text-[12px]">
            <Box l="Çıkış" v={fmt(t.departed, true)} /><Box l="Tahmini varış (ETA)" v={fmt(t.eta_system, true)} hi />
            <Box l="Sözleşme ETA / taşıyıcı ETA" v={`${fmt(t.eta_contract, true)} / ${fmt(t.eta_carrier, true)}`} small /><Box l="İhtiyaç tarihi (ROS) · sapma" v={`${fmt(t.ros)} · ${delay > 0 ? `+${delay} gün` : delay < 0 ? `${delay} gün (erken)` : 'planda'}`} small />
          </div>
          <H>Taşıma sözleşmesi</H>
          <div className="space-y-2 rounded-lg border border-border p-3"><KV rows={con ? [['Sözleşme', `${con.code} · ${con.status}`], ['Taşıyıcı', t.vehicle.carrier], ['Birim fiyat', rate], ['Geçerlilik', `${fmtY(con.valid_from)} – ${fmtY(con.valid_to)}`], ['Bekleme / ceza', `${con.detention_per_day} € / ${con.penalty_per_day} € günlük`], ['Bu sefer (taşıma PO)', tpo ? `${tpo.code} · ${money(tpo.amount)}` : '—']] : [['Sözleşme', '—']]} />
            <button onClick={() => setTab('sozlesme')} className="btn-ghost !px-3 !py-1 text-[12px]"><FileText size={13} />Sözleşmenin tamamı</button></div>
          <H>Konum</H>
          <KV rows={[['Şu an', p.prev && p.next && p.prev !== p.next ? `${p.prev} → ${p.next}` : t.place], ['Koordinat', `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`], ['Güzergâh', t.corridor_name], ['Kat edilen', `${Math.round(p.km).toLocaleString('tr-TR')} km`], ['Varış şantiyesi', pj ? `${pj.city}, ${pj.country}` : t.destination]]} />
          <H>Araç ve firma</H>
          <KV rows={[['Plaka', t.vehicle.plate], ['Araç tipi', VTL[t.vehicle.type]], ['Model / yıl', `${t.vehicle.model} · ${t.vehicle.year}`], ['Dorse', t.trailer ? `${t.trailer.plate} · ${t.trailer.model}` : 'Yok (kamyon)'],
            ['Dorse tipi', t.trailer ? `${TRL[t.trailer.type]} · ${t.trailer.length_m} m · ${t.trailer.axles} aks · ${t.trailer.payload_t} t` : '—'], ['Taşıyıcı firma', `${t.vehicle.carrier}${cr ? ` (${cr.country})` : ''}`], ['Firma sahibi', t.vehicle.owner], ['Firma telefonu', cr?.phone ?? '—'],
            ['GPS cihazı', t.vehicle.gps || 'Yok: şoför uygulaması'], ['Toplam yük', `${kg(t.consignments.reduce((a, c) => a + c.weight_kg, 0))} · ${t.consignments.length} kalem`], ['Muayene', insp ? 'Var: muayene feragati (IRN) gerekli' : 'Yok']]} />
          {t.oog && <><H>Gabari dışı yük</H><div className="rounded-lg border border-warn/40 bg-warn/10 p-3"><KV rows={[['İzin no', t.oog.permit], ['Eskort', t.oog.escort], ['Güzergâh etüdü', t.oog.survey], ['Azami hız', `${t.oog.max_speed_kmh} km/sa`], ['Gabari (G×Y×U)', `${t.oog.width_m} × ${t.oog.height_m} × ${t.oog.length_m} m`]]} /></div></>}
        </>}
        {tab === 'sozlesme' && <>
          <H>Çerçeve sözleşme</H>
          {con ? <div className="rounded-lg border border-border p-3"><KV rows={[['Sözleşme', `${con.code} · ${con.status}`], ['Taşıyıcı', t.vehicle.carrier], ['Hat', con.lane], ['Geçerlilik', `${fmtY(con.valid_from)} – ${fmtY(con.valid_to)}`], ['Birim fiyat', rate], ['Gabari', con.oog_surcharge], ['Bekleme (detention)', `${con.detention_per_day} € / gün (${con.free_days_unloading} gün serbest)`], ['Gecikme cezası', `${con.penalty_per_day} € / gün`], ['Sigorta', con.insurance], ['İmza', con.signed_by]]} /></div> : <p className="text-sm text-muted">Sözleşme yok.</p>}
          <H>Bu seferin taşıma PO’su (call-off)</H>
          {tpo && <div className="space-y-1 text-[12px]"><p className="font-semibold">{tpo.code} · {fmt(tpo.date)} · {money(tpo.amount)}</p><p className="text-muted">{tpo.basis}</p><p className="text-muted">WPS dağıtımı: {(tpo.wps_split ?? []).map((x: any) => `${x.wps} ${WPS_NAME[x.wps] ?? ''}: %${x.share}`).join(' · ')}</p></div>}
          <H>Sözleşmenin dayandığı ihale</H>
          {con && <div className="space-y-1.5 text-[12px]"><p><strong>Taşıma MR</strong> {con.tmr?.code} · {fmt(con.tmr?.date)} · {con.tmr?.scope}</p><p><strong>Taşıma RFQ</strong> {con.trfq?.code} · {fmt(con.trfq?.date)}</p>
            {(con.trfq?.quotes ?? []).map((x: any) => <div key={x.carrier} className={`flex justify-between rounded-md border px-2 py-1.5 ${x.winner ? 'border-ok/50 bg-ok/10' : 'border-border'}`}><span>{x.carrier}</span><strong>{x.basis === 'TRIP' ? `${money(x.rate)} / sefer` : `${x.rate} €/km`}</strong></div>)}</div>}
        </>}
        {tab === 'yuk' && <>
          <H>Bizim yükümüz</H>
          {own.map((c, i) => <div key={i} className="space-y-0.5 rounded-lg border border-border p-3 text-[12px]"><p className="font-semibold">{c.desc}</p><p className="text-muted">{c.item} · {c.qty?.toLocaleString('tr-TR')} {c.uom} · {kg(c.weight_kg)} · {c.volume_m3} m³</p>
            <p>PO <Link href={`/app/siparisler?q=${c.po}`} className="text-gold">{c.po}</Link> / {c.po_line} · {c.mr}</p><p className="text-muted">{c.supplier}</p><p className="text-muted">WPS {c.wps} {WPS_NAME[c.wps ?? ''] ?? ''} · paket {c.package}</p>
            {c.hu && <p className="text-warn">{c.hu.mark}: {c.hu.l_m} × {c.hu.w_m} × {c.hu.h_m} m, {kg(c.hu.weight_kg)}, ağırlık merkezi {c.hu.cog}</p>}</div>)}
          {third.length > 0 && <><H>Aynı araçtaki 3. taraf yükleri</H>
            <p className="text-[12px] text-muted">Bizim payımız: %{Math.round((own.reduce((a, c) => a + c.weight_kg, 0) / t.consignments.reduce((a, c) => a + c.weight_kg, 0)) * 100)} ağırlık; navlun bu oranda bizde.</p>
            {third.map((c, i) => <div key={i} className="flex justify-between gap-2 rounded-lg border border-dashed border-muted/60 p-3 text-[12px]"><span><strong>{c.third_party}</strong><br />{c.pickup} → {c.drop}</span><span className="text-end text-muted">{kg(c.weight_kg)}<br />{c.volume_m3} m³</span></div>)}</>}
        </>}
        {tab === 'zincir' && <>
          <H>Malzeme zinciri: MR → RFQ → PO → Sevkiyat</H>
          {pos2.map((code) => { const po = data.chain[code], mr = po && data.chain[po.mr], rfq = po && data.chain[po.rfq], sh = own.find((c) => c.po === code)?.shipment, shp = sh && data.chain[sh];
            if (!po) return <p key={code} className="text-sm text-muted">{code} zinciri bulunamadı.</p>;
            return (<div key={code} className="space-y-2 rounded-lg border border-border p-3 text-[12px]">
              <p><strong>{mr?.code}</strong> · {fmt(mr?.date)} · {mr?.requester}<br /><span className="text-muted">WPS {mr?.wps} {mr?.wps_name} · {mr?.lines?.length} satır · {mr?.approvals}</span></p>
              <div className="space-y-1 border-s-2 border-border ps-2.5"><p><strong>{rfq?.code}</strong> · açılış {fmt(rfq?.date)} · kapanış {fmt(rfq?.close)}</p>
                {(rfq?.quotes ?? []).map((x: any, i: number) => <div key={i} className={`grid grid-cols-[1fr_auto] gap-x-2 rounded-md border px-2 py-1 ${x.winner ? 'border-ok/50 bg-ok/10' : 'border-border'}`}><span>{x.supplier}</span><strong>{money(x.total)}</strong><span className="text-muted">Termin {x.lead_weeks} hf</span><span className="text-muted">Teknik: {x.tech}</span></div>)}</div>
              <div className="space-y-0.5 border-s-2 border-[#1D4ED8] ps-2.5"><p><strong>{po.code}</strong> · {fmt(po.date)} · {money(po.total)}</p><p>{po.supplier} · {po.incoterm}</p><p className="text-muted">Ödeme: {po.payment} · Muayene: {po.inspection ? 'Var' : 'Yok'}</p>
                {(po.lines ?? []).map((l: any) => <p key={l.no} className="text-muted">{l.no} · {l.desc} · {Number(l.qty).toLocaleString('tr-TR')} {l.uom} · ROS {fmt(l.ros)}</p>)}</div>
              {shp && <div className="border-s-2 border-[#0F766E] ps-2.5"><strong>{shp.code}</strong> · {shp.packing_list} · {shp.cmr}<br /><span className="text-muted">{(shp.docs ?? []).join(', ')}</span></div>}
            </div>); })}
          <p className="text-[11px] text-muted">Bu demo zinciri şimdilik lojistik modülünün kendi kayıtlarında; gerçek MR/RFQ/PO kayıtlarına bağlanması sonraki adım.</p>
        </>}
        {tab === 'sofor' && <>
          <KV rows={[['Şoför', t.driver.name], ['Telefon', t.driver.phone], ['Ehliyet', `${t.driver.licence} · ${t.driver.src_licence}`], ['Dil', t.driver.languages], ['Deneyim', `${t.driver.experience_y} yıl`], ['Yardımcı şoför', t.co_driver || '—']]} />
          <H>Şoförün yolculuk bildirimleri</H>
          {t.reports.slice().reverse().map((r, i) => <div key={i} className="grid grid-cols-[92px_1fr] gap-2 border-b border-border/60 py-2 text-[12px]"><span className="text-muted">{fmt(r.ts, true)}<br /><strong className="text-ink">{RK[r.kind] ?? r.kind}</strong></span><span>{r.text}</span></div>)}
        </>}
        {tab === 'gorev' && t.tasks.map((k) => <div key={k.key} className="space-y-1 rounded-lg border border-border p-3 text-[12px]"><div className="flex justify-between gap-2"><span className="font-semibold text-gold">{k.key}</span><span className={`pill ${k.status === 'Done' ? 'border-ok/50 text-ok' : k.status === 'In Progress' ? 'border-gold/60 text-gold' : 'border-border text-muted'}`}>{({ 'To Do': 'Yapılacak', 'In Progress': 'Sürüyor', Done: 'Tamam' } as any)[k.status] ?? k.status}</span></div><p>{k.title}</p><p className="text-muted">{k.assignee} · termin {fmt(k.due)} · öncelik {k.priority}</p></div>)}
        {tab === 'not' && t.notes.slice().reverse().map((n, i) => <div key={i} className="space-y-1 rounded-lg border border-warn/30 bg-warn/5 p-3 text-[12px]"><p className="text-muted">{n.author} · {fmt(n.ts, true)}</p><p>{n.text}</p></div>)}
        {tab === 'belge' && t.documents.map((d) => <div key={d} className="flex items-center gap-2 rounded-lg border border-border p-3 text-[12px]"><FileText size={15} className="text-muted" />{d}</div>)}
        {tab === 'olay' && <>
          <Link href={`/app/lojistik/gecmis?t=${t.code}`} className="btn-gold w-full justify-center"><Route size={15} />Güzergâh ve duruş geçmişini aç</Link>
          <p className="text-[12px] text-muted">Aracın çıkıştan bu yana geçtiği yerler, nerede ne kadar durduğu (mola, dinlenme, sınır, feribot) ve tüm cihazlardan gelen konumlar harita üzerinde.</p>
          <H>Bu seferdeki takip cihazları</H>
          {t.trackers.length ? t.trackers.map((k) => <div key={k.code} className="space-y-0.5 rounded-lg border border-border p-3 text-[12px]"><p className="flex justify-between gap-2"><strong>{k.label}</strong><span className="pill border-border text-muted">{TRK[k.kind]}</span></p><p className="text-muted">{k.provider} · {k.serial} · her {k.poll_minutes} dk</p><p className="text-muted">Son okuma: {fmt(k.last_fetch, true)}</p></div>) : <p className="text-[12px] text-muted">Cihaz tanımlı değil.</p>}
          <Link href="/app/lojistik/cihazlar" className="text-[12px] font-semibold text-gold">Takip cihazlarını yönet →</Link>
        </>}
      </div>
    </aside>);
}
function Box({ l, v, hi, small }: { l: string; v: string; hi?: boolean; small?: boolean }) {
  return <div className={`rounded-lg border p-2.5 ${hi ? 'border-gold/50 bg-gold/10' : 'border-border'}`}><p className="text-[11px] text-muted">{l}</p><p className={small ? 'font-semibold' : 'text-[14px] font-bold'}>{v}</p></div>;
}
