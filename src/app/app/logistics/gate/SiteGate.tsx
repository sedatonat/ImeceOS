'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Empty, Pill } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { byHour, calendarDay, gateSites, waitBands, type GateVisit, type Trip } from '@/lib/logistics-pages';
import { addDays, percent, shortDay, total, type ProjectName } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { useUrlState } from '../../supply-chain/parts';
import { tons, TripDrawer } from '../parts';

const RECENT = 16;
const min = (n: number) => tx('{n} min', { n: fmtNum(Math.round(n), 0) });
const Bars = ({ rows, label }: { rows: { key: string; n: number; hot?: boolean; text: string; tip?: string }[]; label: string }) => {
  const top = Math.max(1, ...rows.map((r) => r.n));
  return <ul className="mt-4 flex h-[170px] items-end gap-2" aria-label={label}>{rows.map((r) => <li key={r.key} title={r.tip} className="flex min-w-0 flex-1 flex-col items-center text-[12px]"><b className="font-semibold tabular-nums">{r.n || ''}</b><span aria-hidden className={`mt-1 w-full max-w-[44px] rounded-t-sm ${r.hot ? 'bg-gold' : 'bg-ink/70'}`} style={{ height: (r.n / top) * 112 }} /><span className="mt-1 whitespace-nowrap text-muted">{r.text}</span></li>)}</ul>;
};

/** How long vehicles wait at the gate, where and when; the free time is the black line. */
export default function SiteGate({ visits, sites, trips, projects, today }: { visits: GateVisit[]; sites: { id: string; name: string; job: string | null }[]; trips: Trip[]; projects: ProjectName[]; today: string }) {
  const [at, setAt] = useUrlState('site');
  const [open, setOpen] = useState<Trip | null>(null);
  const rows = gateSites(visits), sel = rows.find((r) => r.site === at) ?? rows[0], site = (id: string) => sites.find((s) => s.id === id)?.name ?? '—';
  const over = visits.filter((v) => v.wait > v.free), waiting = visits.filter((v) => v.waiting), tomorrow = addDays(today, 1);
  const soon = trips.map((t) => ({ t, d: calendarDay(t, today) })).filter((x) => x.d === today || x.d === tomorrow).sort((a, b) => a.d!.localeCompare(b.d!));
  const name = (job: string) => projects.find((p) => p.job === job)?.name ?? job;
  if (!sel) return <div><PageTitle title={tx('Gate at the site')} /><div className="p-6"><Empty title={tx('No gate times in the last 90 days')} text={tx('Enter the arrival and entry time on a goods receipt and it will show up here.')} /></div></div>;
  const recent = [...sel.visits].sort((a, b) => b.day.localeCompare(a.day) || b.hour - a.hour).slice(0, RECENT), max = Math.max(...recent.map((v) => Math.max(v.wait, v.free))) * 1.05, top = Math.max(...rows.map((r) => r.avg)), hours = byHour(sel.visits);
  return (
    <div>
      <PageTitle title={tx('Gate at the site')} sub={tx('{n} vehicles in the last 90 days, {o} waited longer than the free time ({p})', { n: visits.length, o: over.length, p: percent((over.length / visits.length) * 100) })} />
      <div className="space-y-5 p-4 sm:p-6">
        {waiting.length > 0 && <section className="card ink p-4"><h2 className="mb-2 text-[16px] font-semibold">{tx('{n} vehicles are waiting at the gate now', { n: waiting.length })}</h2><ul className="flex flex-wrap gap-2 text-[13px]">{waiting.map((v) => <li key={v.id}><Link href={`/app/warehouse/${v.id}`} className="hover:underline">{site(v.site)}, {v.number}, {min(v.wait)}</Link></li>)}</ul></section>}
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
          <section className="card overflow-hidden"><h2 className="border-b border-border p-4 text-[16px] font-semibold">{tx('Waiting by site')}</h2>
            <ul className="divide-y divide-border">{rows.map((r) => (
              <li key={r.site}><button type="button" aria-pressed={r === sel} onClick={() => setAt(r.site)} className={`grid w-full grid-cols-[minmax(0,1fr)_90px_62px] items-center gap-3 px-4 py-2.5 text-start text-[13px] ${r === sel ? 'pressed' : 'hover:bg-surface-2/60'}`}>
                <span className="min-w-0"><span className="block truncate font-medium">{site(r.site)}</span><span className="block text-[12px] text-muted">{tx('{n} vehicles, {o} over', { n: r.visits.length, o: r.over })}</span></span>
                <span aria-hidden className="track block h-2 overflow-hidden rounded-full"><span className={`block h-full rounded-full ${r.avg > 120 ? 'bg-danger' : r.avg > 90 ? 'bg-gold' : 'bg-ink/70'}`} style={{ width: `${(r.avg / top) * 100}%` }} /></span>
                <b className="text-end font-semibold tabular-nums">{min(r.avg)}</b></button></li>))}</ul>
          </section>
          <section className="card overflow-hidden"><div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border p-4"><h2 className="text-[16px] font-semibold">{tx('{s}, latest vehicles', { s: site(sel.site) })}</h2><span className="text-[12px] text-muted">{tx('The line marks the free time. {n} past it in total.', { n: tx('{n} h', { n: fmtNum(Math.round(sel.excess / 60), 0) }) })}</span></div>
            <ul className="space-y-1 p-4 text-[13px]">{recent.map((v) => { const x = (n: number) => `${(n / max) * 100}%`, long = v.wait > v.free; return (
              <li key={v.id}><Link href={`/app/warehouse/${v.id}`} title={long ? tx('{n} past the free time', { n: min(v.wait - v.free) }) : undefined} className="grid grid-cols-[52px_minmax(0,1fr)_62px] items-center gap-3 rounded-md py-1 hover:bg-surface-2/60 sm:grid-cols-[52px_150px_minmax(0,1fr)_62px]">
                <span className="whitespace-nowrap text-muted">{shortDay(v.day)}</span><span className="hidden truncate sm:block">{v.number}</span>
                <span aria-hidden className="track relative block h-[18px] rounded"><span className="absolute inset-y-0 start-0 rounded-s bg-ink/60" style={{ width: x(Math.min(v.wait, v.free)) }} />{long && <span className="absolute inset-y-0 rounded-e bg-gold" style={{ insetInlineStart: x(v.free), width: x(v.wait - v.free) }} />}<span className="absolute -inset-y-0.5 w-0.5 bg-ink" style={{ insetInlineStart: x(v.free) }} /></span>
                <span className={`text-end tabular-nums ${long ? 'font-semibold' : ''}`}>{min(v.wait)}</span></Link></li>); })}</ul>
          </section>
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
          <section className="card p-4"><h2 className="text-[16px] font-semibold">{tx('How long they wait')}</h2><p className="text-[12px] text-muted">{tx('All sites, vehicles by waiting time in minutes')}</p><Bars label={tx('How long they wait')} rows={waitBands(visits).map((b) => ({ key: String(b.from), n: b.n, hot: b.from >= 120, text: b.to === null ? `${b.from}+` : `${b.from}–${b.to}` }))} /></section>
          <section className="card p-4"><h2 className="text-[16px] font-semibold">{tx('When they arrive')}</h2><p className="text-[12px] text-muted">{tx('{s}, vehicles by hour of arrival', { s: site(sel.site) })}</p><Bars label={tx('When they arrive')} rows={hours.map((h) => ({ key: String(h.hour), n: h.n, hot: (h.wait ?? 0) > 120, text: `${h.hour}:00`, tip: h.wait === null ? undefined : tx('average wait {n}', { n: min(h.wait) }) }))} /><p className="mt-2 text-[12px] text-muted">{tx('Orange: average wait above two hours')}</p></section>
          <section className="card overflow-hidden lg:col-span-2 xl:col-span-1"><div className="border-b border-border p-4"><h2 className="text-[16px] font-semibold">{tx('Arriving today and tomorrow')}</h2><p className="text-[12px] text-muted">{tx('{n} vehicles', { n: soon.length })}, {tons(total(soon, (x) => x.t.kg))}</p></div>
            <ul className="max-h-[220px] divide-y divide-border overflow-y-auto">{soon.map(({ t, d }) => <li key={t.code}><button type="button" onClick={() => setOpen(t)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-start text-[13px] hover:bg-surface-2/60"><span className="min-w-0"><span className="block font-medium">{name(t.job)}</span><span className="block truncate text-[12px] text-muted">{t.cargo || t.origin}</span></span><span className="flex shrink-0 items-center gap-2">{tons(t.kg)}<Pill dot={false} tone={d === today ? 'gold' : 'muted'}>{d === today ? tx('today') : tx('tomorrow')}</Pill></span></button></li>)}{!soon.length && <li><Empty compact title={tx('No vehicle is expected today or tomorrow')} /></li>}</ul>
          </section>
        </div>
      </div>
      {open && <TripDrawer t={open} today={today} project={name(open.job)} onClose={() => setOpen(null)} />}
    </div>
  );
}
