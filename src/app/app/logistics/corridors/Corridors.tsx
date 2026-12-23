'use client';
import { useState } from 'react';
import { ChevronDown, Truck } from 'lucide-react';
import { Empty } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { isHeld, isLate, isOpen, lanes, margin, type Trip } from '@/lib/logistics-pages';
import { shortDay, type ProjectName } from '@/lib/supply-chain';
import { tx, uiLocale } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { DataTable, ProjectSelect, useUrlState } from '../../supply-chain/parts';
import { etaText, statusOf, tripCols, TripDrawer } from '../parts';

const FIRST = 14;
const tone = (t: Trip, today: string) => (isLate(t, today) ? 'bg-danger' : isHeld(t) ? 'bg-gold' : 'bg-muted');

/** Every lane is a straight road; vehicles stand where they are on it. */
export default function Corridors({ trips, projects, today }: { trips: Trip[]; projects: ProjectName[]; today: string }) {
  const [project, setProject] = useUrlState('project');
  const [lane, setLane] = useUrlState('lane');
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Trip | null>(null);
  const live = trips.filter((t) => isOpen(t) && (!project || t.job === project)), rows = lanes(live, today), shown = all ? rows : rows.filter((r, i) => i < FIRST || r.lane === lane);
  const name = (job: string) => projects.find((p) => p.job === job)?.name ?? job;
  const cols = tripCols(today);
  return (
    <div>
      <PageTitle title={tx('Corridors')} sub={tx('{n} open trips on {l} lanes, {late} arrive after the date needed on site', { n: live.length, l: rows.length, late: live.filter((t) => isLate(t, today)).length })}><ProjectSelect projects={projects} value={project} onChange={setProject} /></PageTitle>
      <div className="p-4 sm:p-6">
        <section className="card overflow-hidden">
          <p className="flex flex-wrap gap-x-5 gap-y-1 border-b border-border px-4 py-3 text-[12px] text-muted sm:px-5">
            {([['bg-danger', tx('arrives after the need date')], ['bg-gold', tx('delayed, at the border or in customs')], ['bg-muted', tx('on schedule')]] as const).map(([c, l]) => <span key={c} className="flex items-center gap-1.5"><span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${c}`} />{l}</span>)}
          </p>
          {!rows.length && <Empty compact title={tx('No open trips')} />}
          <ul className="divide-y divide-border">
            {shown.map((r) => {
              const on = r.lane === lane;
              return (
                <li key={r.lane} className={on ? 'bg-surface-2/50' : ''}>
                  <div className="grid items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-5 lg:grid-cols-[230px_minmax(0,1fr)_165px]">
                    <button type="button" aria-expanded={on} onClick={() => setLane(on ? '' : r.lane)} className="flex items-start justify-between gap-2 text-start text-[13px]">
                      <span><span className="block text-[14px] font-medium">{r.stops[0]} → {r.stops[r.stops.length - 1]}</span><span className="block text-[12px] text-muted">{fmtNum(r.km)} km, {tx('{n} trips', { n: r.trips.length })}</span></span>
                      <ChevronDown aria-hidden size={16} className={`mt-0.5 shrink-0 text-muted transition-transform ${on ? 'rotate-180' : ''}`} />
                    </button>
                    <div className="relative mx-2 h-[54px]">
                      <span aria-hidden className="absolute inset-x-0 top-[19px] h-1.5 rounded-full bg-ink" />
                      {r.stops.map((s, i) => { const end = i === r.stops.length - 1, x = (i / Math.max(1, r.stops.length - 1)) * 100; return (
                        <span key={i} aria-hidden>
                          <span className="absolute top-4 h-3 w-3 -translate-x-1/2 rounded-full border-[3px] border-ink bg-surface" style={{ left: `${x}%` }} />
                          <span className={`absolute top-[38px] whitespace-nowrap text-[11.5px] text-muted ${i === 0 ? '-start-2' : end ? '-end-2' : 'hidden -translate-x-1/2 sm:block'}`} style={i && !end ? { left: `${x}%` } : undefined}>{s}</span>
                        </span>); })}
                      {[...r.trips].sort((a, b) => a.done - b.done || a.code.localeCompare(b.code)).map((t, i) => {
                        const label = `${t.origin} → ${t.destination}, ${statusOf(t)}, ${tx('Estimated arrival')}: ${etaText(t, today)}`;
                        return <button key={t.code} type="button" onClick={() => setOpen(t)} aria-label={label} title={`${t.code}\n${statusOf(t)}${t.place ? `, ${t.place}` : ''}\n${tx('Estimated arrival')}: ${etaText(t, today)}\n${tx('Needed on site')}: ${shortDay(t.ros)}`}
                          className={`absolute grid h-[22px] w-[22px] -translate-x-1/2 place-items-center rounded-md border-2 border-surface text-white shadow hover:z-10 hover:scale-110 ${tone(t, today)}`} style={{ left: `${Math.min(100, Math.max(0, t.km ? (t.done / t.km) * 100 : 0))}%`, top: 4 + (i % 3) * 6 }}><Truck aria-hidden size={12} /></button>;
                      })}
                    </div>
                    <p className="text-[12px] text-muted lg:text-end">
                      {r.late ? <b className="text-[13px] font-semibold text-danger">{tx('{n} trips late', { n: r.late })}</b> : <span className="text-[13px] text-ok">{tx('All arrive in time')}</span>}
                      {r.delay !== null && <span className="ms-2 lg:ms-0 lg:block" title={tx('Average difference between the estimated arrival and the contract date')}>{tx('contract {n} days', { n: `${r.delay > 0 ? '+' : ''}${r.delay.toLocaleString(uiLocale(), { maximumFractionDigits: 1 })}` })}</span>}
                    </p>
                  </div>
                  {on && <div className="border-t border-border bg-surface"><DataTable label={r.lane} cols={[cols.trip, cols.status, cols.place, cols.eta, cols.ros, cols.margin, cols.cargo, cols.kg]} rows={[...r.trips].sort((a, b) => (margin(a, today) ?? 999) - (margin(b, today) ?? 999)).map((t) => ({ ...t, id: t.code }))} onOpen={setOpen} /></div>}
                </li>);
            })}
          </ul>
          {rows.length > FIRST && <div className="border-t border-border p-3 text-center"><button type="button" className="btn-ghost" onClick={() => setAll(!all)}>{all ? tx('Only the first {n} lanes', { n: FIRST }) : tx('Show the other {n} lanes', { n: rows.length - FIRST })}</button></div>}
        </section>
      </div>
      {open && <TripDrawer t={open} today={today} project={name(open.job)} onClose={() => setOpen(null)} />}
    </div>
  );
}
