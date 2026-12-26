'use client';
import { tx, uiLocale } from '@/lib/tx';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { ArrowLeft, Check, Coffee, Flag, AlertTriangle, Camera, Fuel } from 'lucide-react';
import type { LgData } from '@/lib/lojistik';
import { addDriverReport } from '../actions';
import { STL, LTL, RK, fmt, kg, geo, pos } from '../calc';

const MapView = dynamic(() => import('../MapView'), { ssr: false });

const QUICK = [
  { kind: 'STATUS', text: 'All normal, I am on my way.', label: 'All normal', I: Check },
  { kind: 'REST', text: 'Mandatory break started (45 min).', label: 'Break started', I: Coffee },
  { kind: 'BORDER', text: 'I am at the border crossing, a queue is expected.', label: 'At the border now', I: Flag },
  { kind: 'DELAY', text: 'Delay: road closed, a new ETA will follow.', label: 'Reporting a delay', I: AlertTriangle },
  { kind: 'PHOTO', text: 'Cargo photo uploaded.', label: 'Cargo photo', I: Camera },
  { kind: 'FUEL', text: 'Refuelled.', label: 'I refuelled', I: Fuel },
];

export default function SoforClient({ data, initial, canReport }: { data: LgData; initial?: string; canReport: boolean }) {
  const active = data.trips.filter((t) => ['IN_TRANSIT', 'BORDER', 'CUSTOMS', 'DELAYED', 'ON_FERRY', 'LOADING'].includes(t.status));
  const [code, setCode] = useState(initial && data.trips.some((t) => t.code === initial) ? initial : active[0]?.code);
  const t = data.trips.find((x) => x.code === code)!;
  const g = useMemo(() => geo(t), [t]);
  const [now, setNow] = useState(() => Date.now());
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const p = pos(t, g, now);
  const send = (kind: string, text: string) => start(async () => { const r = await addDriverReport(t.code, kind, text); setMsg(r.ok ? tx('Report sent; it is visible on the office screen.') : tx('Could not send: {error}', { error: r.error ?? '' })); if (r.ok) setNote(''); });

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[440px] flex-col bg-canvas">
      <div className="bg-ink px-4 pb-3 pt-4 text-canvas">
        <Link href="/app/tracking" className="mb-2 inline-flex items-center gap-1 text-[11px] opacity-80"><ArrowLeft size={12} />{tx('Office screen')}</Link>
        <p className="text-[11px] opacity-80">ImeceOS {tx('Driver')} · {t.code}</p>
        <p className="font-mono text-[22px] font-bold">{t.vehicle.plate}</p>
        <p className="text-[13px] opacity-90">{t.driver.name} · {STL[t.status]}</p>
      </div>
      <label className="block border-b border-border bg-surface px-3 py-2"><span className="label">{tx('Trip (demo: pick a driver)')}</span>
        <select value={code} onChange={(e) => { setCode(e.target.value); setMsg(null); }} className="input">{active.map((x) => <option key={x.code} value={x.code}>{x.vehicle.plate} · {x.driver.name} · {x.code}</option>)}</select></label>
      <div className="relative h-[220px] shrink-0">
        <MapView points={[{ id: t.code, lng: p.lng, lat: p.lat, color: '#1D4ED8', risk: t.risk, plate: t.vehicle.plate, size: 9, op: 1, show: true }]} routes={[{ id: t.code, kind: 'sel', coords: t.route.map((r) => [r.lng, r.lat]), done: [...t.route.slice(0, p.seg).map((r) => [r.lng, r.lat] as [number, number]), [p.lng, p.lat]] }]}
          sites={data.projects.filter((x) => x.code === t.project).map((x) => ({ code: x.code, lng: x.lng, lat: x.lat }))} focus={{ lng: p.lng, lat: p.lat, padRight: 0, padBottom: 0, zoom: 7 }} />
      </div>
      <div className="flex-1 space-y-3 p-3.5">
        <div className="card space-y-1.5 p-3">
          <p className="text-[12px] text-muted">{t.origin} → {t.destination}</p>
          <div className="h-2 rounded bg-border"><div className="h-2 rounded bg-[#0F766E]" style={{ width: `${Math.round((p.km / t.route_km) * 100)}%` }} /></div>
          <p className="flex justify-between text-[13px] font-semibold"><span>{tx('Next point')}: {p.next ?? t.next_point}</span><span>{Math.round(t.route_km - p.km).toLocaleString(uiLocale())} km</span></p>
          <p className="text-[15px] font-bold text-gold">ETA {fmt(t.eta_system, true)}</p>
          <p className="text-[11px] text-muted">{LTL[t.load_type]} · {p.phase.label}{p.phase.left ? ` · ${p.phase.left}` : ''}{p.speed ? ` · ${p.speed} ${tx('km/h')}` : ''}</p>
        </div>
        {canReport && <>
        <p className="text-[13px] font-semibold">{tx('Quick report')}</p>
        <div className="grid grid-cols-2 gap-2">{QUICK.map(({ kind, text, label, I }) => (
          <button key={kind} disabled={pending} onClick={() => send(kind, tx(text))} className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-border bg-surface text-[13px] font-semibold disabled:opacity-50"><I size={16} />{tx(label)}</button>))}</div>
        <div className="flex gap-2"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={tx('Write a free note…')} className="input" /><button disabled={pending || !note.trim()} onClick={() => send('STATUS', note)} className="btn-gold shrink-0">{tx('Send')}</button></div>
        {msg && <p className="rounded-lg border border-border bg-surface px-3 py-2 text-[12px]">{msg}</p>}
        </>}
        <p className="text-[13px] font-semibold">{tx('My reports')}</p>
        {t.reports.slice().reverse().map((r, i) => <div key={i} className="card p-2.5 text-[12px]"><p className="text-muted">{fmt(r.ts, true)} · {RK[r.kind] ?? r.kind}</p><p>{r.text}</p></div>)}
        <p className="text-[13px] font-semibold">{tx('Cargo on the vehicle')}</p>
        {t.consignments.map((c, i) => <div key={i} className="card flex justify-between gap-2 p-2.5 text-[12px]"><span>{c.owner === 'OWN' ? c.desc : `${c.third_party} (${tx('3rd party')})`}<br /><span className="text-muted">{tx('Unloading')}: {c.owner === 'OWN' ? t.destination : c.drop}</span></span><strong>{kg(c.weight_kg)}</strong></div>)}
        <p className="text-[13px] font-semibold">{tx('Supporting documents')}</p>
        {t.documents.map((d) => <div key={d} className="card p-2.5 text-[12px]">{d}</div>)}
      </div>
    </div>);
}
