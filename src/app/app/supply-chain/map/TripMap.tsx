'use client';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import type { Focus, MapPoint } from '../../tracking/MapView';
import { STL } from '../../tracking/calc';
import { PageTitle } from '../PageTitle';
import { Drawer, Facts, ProjectSelect, useUrlState } from '../parts';
import { Empty, Pill } from '@/components/ui';
import { addDays, shortDay, weekday } from '@/lib/supply-chain';
import type { OpenTrip, Site } from '@/lib/supply-chain-server';
import { tx } from '@/lib/tx';

const MapView = dynamic(() => import('../../tracking/MapView'), { ssr: false, loading: () => <div className="absolute inset-0 grid place-items-center text-sm text-muted">{tx('Loading map…')}</div> });
const DAYS = 21;
const LATE = '#b21c14', SLOW = '#ff7033', FINE = '#3f6f8f';
const color = (t: OpenTrip) => (t.margin !== null && t.margin < 0 ? LATE : t.status === 'DELAYED' || t.status === 'CUSTOMS' ? SLOW : FINE);

const Margin = ({ t }: { t: OpenTrip }) => t.margin === null ? <span className="text-muted">{tx('no need date')}</span>
  : t.margin < 0 ? <span className="font-medium text-danger">{tx('{n} days too late', { n: -t.margin })}</span> : <span className="text-muted">{tx('{n} days spare', { n: t.margin })}</span>;

export default function TripMap({ trips, sites, today }: { trips: OpenTrip[]; sites: Site[]; today: string }) {
  const [project, setProject] = useUrlState('project');
  const [day, setDay] = useUrlState('day');
  const [open, setOpen] = useState<OpenTrip | null>(null);
  const names = useMemo(() => new Map(sites.map((s) => [s.code, s.name])), [sites]);
  const projects = useMemo(() => Array.from(new Set(trips.map((t) => t.job))).sort().map((job) => ({ job, name: names.get(job) ?? job })), [trips, names]);
  const inView = useMemo(() => (project ? trips.filter((t) => t.job === project) : trips), [trips, project]);
  const list = useMemo(() => (day ? inView.filter((t) => t.eta === day && !t.arrived) : inView).slice().sort((a, b) => (a.margin ?? 999) - (b.margin ?? 999)), [inView, day]);
  const picked = useMemo(() => new Set(list.map((t) => t.code)), [list]);
  const points = useMemo<MapPoint[]>(() => inView.map((t) => ({ id: t.code, lng: t.lng, lat: t.lat, color: color(t), risk: false, plate: t.origin && t.destination ? `${t.origin} → ${t.destination}` : t.code, size: open?.code === t.code ? 9 : picked.has(t.code) ? 5.5 : 3, op: picked.has(t.code) ? 0.95 : 0.35, show: false })), [inView, picked, open]);
  const pins = useMemo(() => sites.filter((s) => projects.some((p) => p.job === s.code) && (!project || s.code === project)).map((s) => ({ code: s.city || s.code, lng: s.lng, lat: s.lat })), [sites, projects, project]);
  const focus = useMemo<Focus>(() => (open ? { lng: open.lng, lat: open.lat, padRight: 0, padBottom: 0, zoom: 5.5 } : null), [open]);
  const days = Array.from({ length: DAYS }, (_, i) => { const d = addDays(today, i); return { d, n: inView.filter((t) => !t.arrived && t.eta === d).length }; });
  const max = Math.max(1, ...days.map((x) => x.n)), late = inView.filter((t) => t.margin !== null && t.margin < 0).length;
  return (
    <div className="flex flex-col lg:h-screen">
      <PageTitle title={tx('Map')} sub={tx('Where is the material right now?')}><ProjectSelect projects={projects} value={project} onChange={setProject} /></PageTitle>
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 sm:p-6 lg:min-h-[620px]">
        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section className="card relative h-[55vh] overflow-hidden lg:h-auto" aria-label={tx('Vehicles on the map; the same vehicles are in the list')}>
            <MapView points={points} routes={[]} sites={pins} focus={focus} onPick={(id) => setOpen(trips.find((t) => t.code === id) ?? null)} />
            <p className="absolute start-3 top-3 flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-surface/95 px-3 py-2 text-[12px]">
              {([[LATE, tx('arrives after the need date')], [SLOW, tx('delayed or in customs')], [FINE, tx('on schedule')]] as const).map(([c, t]) => <span key={c} className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{t}</span>)}
            </p>
          </section>
          <section className="card flex max-h-[60vh] min-h-0 flex-col lg:max-h-none">
            <header className="border-b border-border/70 px-4 py-3">
              <h2 className="text-[15px] font-semibold">{day ? tx('Arriving on {d}', { d: shortDay(day) }) : tx('{n} open trips', { n: inView.length })}</h2>
              <p className="text-[12px] text-muted">{day ? tx('{n} vehicles', { n: list.length }) : tx('{n} arrive after the date needed on site', { n: late })}</p>
            </header>
            <ul className="min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
              {list.map((t) => (
                <li key={t.code}><button type="button" onClick={() => setOpen(t)} className="flex w-full items-start gap-3 px-4 py-2.5 text-start text-[13px] hover:bg-surface-2/60">
                  <span className="min-w-0 flex-1"><span className="block font-medium">{t.origin} → {t.destination}</span><span className="block text-[12px] text-muted">{STL[t.status] ?? t.status}{t.place && ` · ${t.place}`}</span></span>
                  <span className="shrink-0 text-end text-[12px]"><span className="block">{t.arrived ? tx('at site') : t.etaPassed ? tx('date passed') : shortDay(t.eta)}</span><Margin t={t} /></span>
                </button></li>))}
              {!list.length && <li><Empty compact title={day ? tx('No arrivals on this day') : tx('No open trips')} /></li>}
            </ul>
          </section>
        </div>
        <section className="card overflow-x-auto px-3 py-2" aria-label={tx('Arrivals in the next 21 days')}>
          <div className="grid min-w-[840px] grid-cols-[repeat(21,minmax(0,1fr))] gap-1">
            {days.map(({ d, n }) => (
              <button key={d} type="button" onClick={() => setDay(day === d ? '' : d)} aria-pressed={day === d} aria-label={`${shortDay(d)}: ${tx('{n} vehicles', { n })}`} className={`flex h-[92px] flex-col items-center justify-end rounded-lg pb-1 ${day === d ? 'pressed' : 'hover:bg-surface-2/60'}`}>
                <span className="text-[12px] font-semibold tabular-nums">{n || ''}</span>
                <span aria-hidden className={`w-4 rounded-t-sm ${day === d ? 'bg-gold' : 'bg-ink'}`} style={{ height: (n / max) * 34 }} />
                <span className="mt-1 text-[11px] text-muted">{weekday(d)}</span><span className="whitespace-nowrap text-[12px]">{+d.slice(8)}</span>
              </button>))}
          </div>
        </section>
      </div>
      {open && (
        <Drawer title={`${open.origin} → ${open.destination}`} sub={`${open.code} · ${names.get(open.job) ?? open.job}`} onClose={() => setOpen(null)}>
          <Facts rows={[
            [tx('Status'), STL[open.status] ?? open.status],
            [tx('Last position'), `${open.place || '—'}${open.lastPing ? `, ${shortDay(open.lastPing)}` : ''}`],
            [tx('Estimated arrival'), open.arrived ? tx('at site') : open.etaPassed ? <Pill key="p" tone="warn">{tx('The estimated date has passed; no new date given')}</Pill> : shortDay(open.eta)],
            [tx('Needed on site'), shortDay(open.ros)],
            [tx('Days to spare'), <Margin key="m" t={open} />],
          ]} />
          <Link href="/app/tracking" className="btn-gold mt-6">{tx('Open vehicle tracking')}</Link>
        </Drawer>)}
    </div>
  );
}
