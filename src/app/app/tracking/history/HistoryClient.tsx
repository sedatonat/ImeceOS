'use client';
import { tx, L, uiLocale } from '@/lib/tx';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Search, Download, MapPin } from 'lucide-react';
import type { LgEvent, LgTrip } from '@/lib/lojistik';
import { SEED_NOW, STL, STC, VTL, LTL, TRK, fmt, ms, geo, pos } from '../calc';
import type { TStop } from './TrackMap';

const TrackMap = dynamic(() => import('./TrackMap'), { ssr: false, loading: () => <div className="absolute inset-0 flex items-center justify-center text-sm text-muted">{tx('Loading map…')}</div> });

type Lite = Pick<LgTrip, 'code' | 'project' | 'status' | 'load_type'> & { plate: string; driver: string; carrier: string };
const KIND: Record<string, { l: string; c: string }> = L({
  STOP_LOAD: { l: 'Loading stop', c: '#64748B' }, STOP_BREAK: { l: 'Break', c: '#0891B2' }, STOP_REST: { l: 'Rest', c: '#1D4ED8' }, STOP_BORDER: { l: 'Border / customs', c: '#7C3AED' },
  STOP_FERRY: { l: 'Ferry', c: '#0EA5E9' }, STOP_UNLOAD: { l: 'Arrival / unloading', c: '#15803D' }, STOP: { l: 'Stop', c: '#475569' },
});
const SRCL: Record<string, string> = L({ TEL: 'Telematics', DRV: 'Driver phone', OPS: 'Manual entry', TAG: 'AirTag', GPS: 'GPS tracker', SIM: 'Live (demo)' });
const hav = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => { const R = 6371, r = Math.PI / 180; const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const dur = (h: number) => (h >= 24 ? tx('{d} d {h} h', { d: Math.floor(h / 24), h: Math.round(h % 24) }) : h >= 1 ? tx('{h} h {m} min', { h: Math.floor(h), m: Math.round((h % 1) * 60) }) : tx('{n} min', { n: Math.round(h * 60) }));
const isStop = (e: LgEvent) => (e.type ? e.type.startsWith('STOP') : (e.speed ?? 0) <= 3);

type Stop = { id: number; kind: string; place: string; lat: number; lng: number; from: string; to: string; h: number };
function stopsOf(ev: LgEvent[]): Stop[] {
  const out: Stop[] = []; let cur: LgEvent[] = [];
  const flush = (next?: LgEvent) => {
    if (!cur.length) return;
    const a = cur[0], b = next ?? cur[cur.length - 1];
    const h = (ms(b.ts) - ms(a.ts)) / 3600000;
    if (h >= 1 / 6) out.push({ id: out.length, kind: a.type && KIND[a.type] ? a.type : 'STOP', place: a.place, lat: a.lat, lng: a.lng, from: a.ts, to: b.ts, h });
    cur = [];
  };
  for (const e of ev) {
    if (isStop(e) && (!cur.length || (cur[0].type === e.type && hav(cur[0], e) < 2))) cur.push(e);
    else { flush(e); if (isStop(e)) cur.push(e); }
  }
  flush();
  return out;
}

export default function HistoryClient({ trips, trip, events }: { trips: Lite[]; trip: LgTrip; events: LgEvent[] }) {
  const [q, setQ] = useState('');
  const [range, setRange] = useState<'all' | '24' | '72'>('all');
  const [showTag, setShowTag] = useState(true);
  const [selStop, setSelStop] = useState<number | null>(null);
  const [scrub, setScrub] = useState(1);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(id); }, []);
  useEffect(() => { setSelStop(null); setScrub(1); }, [trip.code]);

  // Recorded track plus a live (simulated) record from where the demo data ends until now, every 30 min.
  const all = useMemo(() => {
    const g = geo(trip); const live: LgEvent[] = [];
    const last = events.filter((e) => e.src !== 'TAG').at(-1);
    const start = Math.max(SEED_NOW, last ? ms(last.ts) : SEED_NOW) + 1800000;
    for (let t = start, n = 0; t <= now && n < 2500; t += 1800000, n++) {
      const p = pos(trip, g, t);
      const type = p.phase.kind === 'drive' ? 'DRIVE' : p.phase.kind === 'break' ? 'STOP_BREAK' : p.phase.kind === 'rest' ? 'STOP_REST'
        : ({ BORDER: 'STOP_BORDER', CUSTOMS: 'STOP_BORDER', ON_FERRY: 'STOP_FERRY', ARRIVED: 'STOP_UNLOAD', LOADING: 'STOP_LOAD', DELAYED: 'STOP_REST' } as Record<string, string>)[trip.status] ?? 'STOP_UNLOAD';
      const d = new Date(t + 3 * 3600000).toISOString().slice(0, 16);
      live.push({ ts: d, lat: p.lat, lng: p.lng, place: p.phase.kind === 'stop' ? trip.place : p.prev ?? trip.place, src: 'SIM', speed: p.speed, type, tracker: null, acc: null });
    }
    return [...events, ...live];
  }, [events, trip, now]);

  const cut = range === 'all' ? 0 : now - +range * 3600000;
  const main = all.filter((e) => e.src !== 'TAG' && ms(e.ts) >= cut);
  const tags = all.filter((e) => e.src === 'TAG' && ms(e.ts) >= cut);
  const stops = useMemo(() => stopsOf(main), [main.length, trip.code, range]); // eslint-disable-line react-hooks/exhaustive-deps
  let km = 0, driveH = 0;
  for (let i = 1; i < main.length; i++) { km += hav(main[i - 1], main[i]); if (main[i].type === 'DRIVE' || (!main[i].type && (main[i].speed ?? 0) > 3)) driveH += (ms(main[i].ts) - ms(main[i - 1].ts)) / 3600000; }
  km *= 1.18;
  const spanH = main.length > 1 ? (ms(main.at(-1)!.ts) - ms(main[0].ts)) / 3600000 : 0;
  const stopH = stops.reduce((a, s) => a + s.h, 0);
  const longest = stops.slice().sort((a, b) => b.h - a.h)[0];
  const byKind = Object.entries(stops.reduce((m, s) => { m[s.kind] = (m[s.kind] ?? 0) + s.h; return m; }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1]);
  const maxH = Math.max(1, ...stops.map((s) => s.h));
  const mapStops: TStop[] = stops.map((s) => ({ id: s.id, lng: s.lng, lat: s.lat, color: KIND[s.kind].c, r: 5 + Math.sqrt(s.h / maxH) * 14, label: s.place, sel: selStop === s.id }));

  // Zaman imleci
  const t0 = main.length ? ms(main[0].ts) : 0, t1 = main.length ? ms(main.at(-1)!.ts) : 0, tc = t0 + (t1 - t0) * scrub;
  let cursor: [number, number] | null = null, cursorE: LgEvent | null = null;
  if (main.length) { const i = Math.max(0, main.findIndex((e) => ms(e.ts) >= tc)); const a = main[Math.max(0, i - 1)], b = main[i]; const f = ms(b.ts) === ms(a.ts) ? 0 : (tc - ms(a.ts)) / (ms(b.ts) - ms(a.ts)); cursor = [a.lng + (b.lng - a.lng) * f, a.lat + (b.lat - a.lat) * f]; cursorE = b; }
  const strip = main.slice(1).map((e, i) => ({ l: ((ms(main[i].ts) - t0) / (t1 - t0 || 1)) * 100, w: ((ms(e.ts) - ms(main[i].ts)) / (t1 - t0 || 1)) * 100, c: e.type === 'DRIVE' || (!e.type && (e.speed ?? 0) > 3) ? '#1D4ED8' : KIND[e.type ?? 'STOP']?.c ?? '#94A3B8' }));

  const csv = () => {
    const rows = [[tx('recorded_at'), tx('latitude'), tx('longitude'), tx('place_name'), tx('source'), tx('speed_kmh'), tx('event_type'), tx('device'), tx('accuracy_m')], ...all.map((e) => [e.ts, e.lat, e.lng, e.place, SRCL[e.src] ?? e.src, e.speed ?? '', e.type ?? '', e.tracker ?? '', e.acc ?? ''])];
    const blob = new Blob(['﻿' + rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${trip.code}-${tx('location-history')}.csv`; a.click();
  };
  const ql = q.toLocaleLowerCase('tr-TR');
  const list = trips.filter((t) => !ql || `${t.plate} ${t.code} ${t.driver} ${t.carrier}`.toLocaleLowerCase('tr-TR').includes(ql));

  return (
    <div className="flex min-w-0 flex-col lg:h-screen">
      <header className="flex flex-wrap items-end gap-3 border-b border-border px-5 py-3">
        <div className="me-2"><p className="kicker">{tx('Logistics · location history')}</p><h1 className="mt-1 text-[20px] font-semibold">{trip.vehicle.plate} <span className="text-[14px] font-normal text-muted">· {trip.code} · {VTL[trip.vehicle.type]} · {LTL[trip.load_type]}</span></h1></div>
        <p className="min-w-[220px] flex-1 pb-1 text-[12px] text-muted">{trip.origin} → {trip.destination} · {trip.driver.name} · {trip.vehicle.carrier}</p>
        <div className="flex gap-1">{([['all', tx('Whole trip')], ['72', tx('Last 3 days')], ['24', tx('Last 24 hours')]] as const).map(([k, l]) => <button key={k} onClick={() => { setRange(k); setSelStop(null); setScrub(1); }} className={range === k ? 'btn-gold !py-2' : 'btn-ghost !py-2'}>{l}</button>)}</div>
        <label className="flex items-center gap-2 pb-2 text-[12px]"><input type="checkbox" checked={showTag} onChange={(e) => setShowTag(e.target.checked)} />{tx('AirTag points')} ({tags.length})</label>
        <button onClick={csv} className="btn-ghost !py-2"><Download size={14} />CSV</button>
        <Link href={`/app/tracking`} className="btn-ghost !py-2"><MapPin size={14} />{tx('Live map')}</Link>
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="flex max-h-64 w-full shrink-0 flex-col border-b border-border bg-surface lg:max-h-none lg:w-[270px] lg:border-b-0 lg:border-e">
          <div className="border-b border-border p-3"><span className="flex items-center gap-2 rounded-lg border border-border bg-canvas px-2"><Search size={14} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Plate, trip, driver')} className="w-full bg-transparent py-2 text-sm outline-none" /></span></div>
          <div className="flex-1 overflow-y-auto">{list.map((t) => (
            <Link key={t.code} href={`/app/tracking/history?t=${t.code}`} className={`block border-b border-border/60 px-3 py-2 ${t.code === trip.code ? 'bg-gold/10' : 'hover:bg-surface-2'}`}>
              <span className="flex items-center justify-between gap-2"><strong className="font-mono text-[13px]">{t.plate}</strong><span className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-white" style={{ background: STC[t.status] }}>{STL[t.status]}</span></span>
              <span className="block text-[11px] text-muted">{t.code} · {t.driver}</span>
            </Link>))}</div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="grid grid-cols-2 gap-2 border-b border-border p-3 sm:grid-cols-3 xl:grid-cols-6">
            {([[tx('Distance covered'), `${Math.round(km).toLocaleString(uiLocale())} km`], [tx('Total time'), dur(spanH)], [tx('Driving time'), dur(driveH)], [tx('Stop time'), dur(stopH)], [tx('Average speed (driving)'), driveH ? `${Math.round(km / driveH)} ${tx('km/h')}` : '—'], [tx('Longest stop'), longest ? `${dur(longest.h)} · ${longest.place}` : '—']] as [string, string][]).map(([l, v]) =>
              <div key={l} className="rounded-lg border border-border px-3 py-2"><p className="text-[11px] text-muted">{l}</p><p className="truncate text-[15px] font-semibold">{v}</p></div>)}
          </div>
          <div className="relative h-[60vh] min-h-0 flex-none lg:h-auto lg:flex-1">
            <TrackMap line={main.map((e) => [e.lng, e.lat])} plan={trip.route.map((r) => [r.lng, r.lat])} stops={mapStops} tags={showTag ? tags.map((e) => [e.lng, e.lat]) : []} cursor={cursor} fitKey={`${trip.code}-${range}`}
              fly={selStop != null && stops[selStop] ? [stops[selStop].lng, stops[selStop].lat] : null} onStop={setSelStop} />
            <div className="absolute start-3 top-3 z-10 space-y-1 rounded-lg border border-border bg-surface/95 p-2.5 text-[11px] shadow">
              <p className="flex items-center gap-2"><span className="h-1 w-5 rounded bg-[#1D4ED8]" />{tx('Route travelled')}</p>
              <p className="flex items-center gap-2"><span className="h-0 w-5 border-t-2 border-dashed border-[#94A3B8]" />{tx('Planned route')}</p>
              {Object.entries(KIND).filter(([k]) => k !== 'STOP').map(([k, v]) => <p key={k} className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: v.c }} />{v.l}</p>)}
              <p className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[#EA580C]" />{tx('AirTag position (approximate)')}</p>
              <p className="text-muted">{tx('Circle size = stop duration')}</p>
            </div>
          </div>
          <div className="space-y-1.5 border-t border-border px-4 py-2.5">
            <div className="relative h-3 overflow-hidden rounded bg-border">{strip.map((s, i) => <span key={i} className="absolute top-0 h-3" style={{ left: `${s.l}%`, width: `${Math.max(0.05, s.w)}%`, background: s.c }} />)}</div>
            <input type="range" min={0} max={1000} value={Math.round(scrub * 1000)} onChange={(e) => setScrub(+e.target.value / 1000)} className="w-full" aria-label={tx('Time cursor')} />
            <p className="flex flex-wrap justify-between gap-2 text-[12px]"><span className="text-muted">{main[0] ? fmt(main[0].ts, true) : ''}</span>
              <strong>{fmt(tc, true)} · {cursorE?.place} · {cursorE ? (cursorE.type === 'DRIVE' ? tx('driving {speed} km/h', { speed: cursorE.speed ?? '' }) : KIND[cursorE.type ?? 'STOP']?.l ?? tx('stopped')) : ''} · {cursorE ? SRCL[cursorE.src] ?? cursorE.src : ''}</strong>
              <span className="text-muted">{main.at(-1) ? fmt(main.at(-1)!.ts, true) : ''}</span></p>
          </div>
        </div>
        <aside className="flex w-full shrink-0 flex-col border-t border-border bg-surface lg:w-[380px] lg:border-s lg:border-t-0">
          <div className="space-y-2 border-b border-border p-3">
            <p className="text-[13px] font-semibold">{tx('Stops')} · {stops.length}</p>
            <div className="flex flex-wrap gap-1.5">{byKind.map(([k, h]) => <span key={k} className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[11px]"><span className="h-2.5 w-2.5 rounded-full" style={{ background: KIND[k].c }} />{KIND[k].l} {dur(h)}</span>)}</div>
          </div>
          <div className="flex-1 overflow-y-auto">{stops.slice().reverse().map((s) => (
            <button key={s.id} onClick={() => { setSelStop(s.id); setScrub(t1 > t0 ? (ms(s.from) - t0) / (t1 - t0) : 1); }} className={`grid w-full grid-cols-[14px_1fr_auto] gap-2 border-b border-border/60 px-3 py-2 text-start text-[12px] ${selStop === s.id ? 'bg-gold/10' : 'hover:bg-surface-2'}`}>
              <span className="mt-1 h-3 w-3 rounded-full" style={{ background: KIND[s.kind].c }} />
              <span><strong>{s.place}</strong><span className="block text-muted">{KIND[s.kind].l} · {fmt(s.from, true)} → {fmt(s.to, true)}</span></span>
              <span className="font-semibold">{dur(s.h)}</span>
            </button>))}
            {!stops.length && <p className="p-4 text-sm text-muted">{tx('No stops in this period.')}</p>}
          </div>
          <div className="space-y-2 border-t border-border p-3">
            <p className="text-[13px] font-semibold">{tx('Trackers')}</p>
            {trip.trackers.map((k) => { const n = all.filter((e) => e.tracker === k.code).length; return (
              <div key={k.code} className="rounded-lg border border-border p-2.5 text-[12px]"><p className="flex justify-between gap-2"><strong className="truncate">{k.label}</strong><span className="shrink-0 text-muted">{TRK[k.kind]}</span></p><p className="text-muted">{k.provider} · {tx('every {n} min', { n: k.poll_minutes })} · {tx('{n} records', { n })} · {tx('latest')} {fmt(k.last_fetch, true)}</p></div>); })}
            <Link href="/app/tracking/devices" className="text-[12px] font-semibold text-gold">{tx('Add / manage devices →')}</Link>
          </div>
        </aside>
      </div>
    </div>);
}
