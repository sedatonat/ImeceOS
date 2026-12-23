'use client';
import { useState, useTransition } from 'react';
import { Empty } from '@/components/ui';
import { calendarDay, DAY_CAPACITY, etaPassed, margin, type Trip } from '@/lib/logistics-pages';
import { addDays, shortDay, weekday, type ProjectName } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { DataTable, ProjectSelect, useUrlState } from '../../supply-chain/parts';
import { setSlot } from '../actions';
import { tons, tripCols, TripDrawer } from '../parts';

const DAYS = 10, WEEKS = 6;

/** Sites in rows, days in columns, one box per vehicle. Dropping a box on another day agrees that day with the site. */
export default function ArrivalCalendar({ trips, projects, today, canChange }: { trips: Trip[]; projects: ProjectName[]; today: string; canChange: boolean }) {
  const [project, setProject] = useUrlState('project');
  const [week, setWeek] = useUrlState('week', '0');
  const [moved, setMoved] = useState<Record<string, string | null>>({});
  const [over, setOver] = useState('');
  const [note, setNote] = useState('');
  const [open, setOpen] = useState<Trip | null>(null);
  const [busy, start] = useTransition();
  const w = Math.min(WEEKS, Math.max(0, +week || 0)), days = Array.from({ length: DAYS }, (_, i) => addDays(today, w * 7 + i));
  const mine = trips.filter((t) => t.status !== 'UNLOADED' && (!project || t.job === project)).map((t) => (t.code in moved ? { ...t, slot: moved[t.code] } : t));
  const at = new Map(mine.map((t) => [t.code, calendarDay(t, today)])), seen = mine.filter((t) => days.includes(at.get(t.code) ?? ''));
  const name = (job: string) => projects.find((p) => p.job === job)?.name ?? job;
  const rows = [...new Set(seen.map((t) => t.job))].map((job) => ({ job, trips: seen.filter((t) => t.job === job) })).sort((a, b) => b.trips.length - a.trips.length || name(a.job).localeCompare(name(b.job)));
  const noDate = mine.filter((t) => !at.get(t.code) && etaPassed(t, today)), cols = tripCols(today);
  const move = (code: string, day: string | null) => {
    const t = mine.find((x) => x.code === code);
    if (!t || at.get(code) === day) return;
    const before = t.slot;
    setMoved((m) => ({ ...m, [code]: day })); setNote('');
    start(async () => {
      const r = await setSlot(code, day);
      if (r.error) { setMoved((m) => ({ ...m, [code]: before })); setNote(r.error); } else setNote(day ? tx('{t}: unloading day is now {d}.', { t: `${t.origin} → ${t.destination}`, d: shortDay(day) }) : tx('{t}: the estimated arrival counts again.', { t: `${t.origin} → ${t.destination}` }));
    });
  };
  const late = (t: Trip) => !!t.ros && (at.get(t.code) ?? '') > t.ros;
  const picked = open && mine.find((t) => t.code === open.code);
  return (
    <div>
      <PageTitle title={tx('Arrival calendar')} sub={tx('{n} vehicles at {s} sites. More than {c} vehicles on one day at a site is marked.', { n: seen.length, s: rows.length, c: DAY_CAPACITY })}>
        <button type="button" className="btn-ghost" disabled={w === 0} onClick={() => setWeek(String(w - 1))}>‹ {tx('Previous')}</button>
        <button type="button" className="btn-ghost" disabled={w === WEEKS} onClick={() => setWeek(String(w + 1))}>{tx('Next')} ›</button>
        <ProjectSelect projects={projects} value={project} onChange={setProject} />
      </PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <section className="card overflow-hidden">
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={tx('Arrival calendar')}>
            <table className="w-full min-w-[1080px] table-fixed border-collapse text-[13px]">
              <thead><tr className="border-b border-border"><th className="w-[150px] px-4 py-3 text-start font-medium text-muted">{tx('Site')}</th>{days.map((d) => <th key={d} className={`px-1 py-3 text-center font-medium ${d === today ? 'text-ink' : 'text-muted'}`}><span className="block text-[12px]">{d === today ? tx('today') : weekday(d)}</span><span className="block whitespace-nowrap">{shortDay(d)}</span></th>)}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.job} className="border-b border-border">
                    <th scope="row" className="px-4 py-2 text-start align-top font-medium">{name(r.job)}</th>
                    {days.map((d) => {
                      const here = r.trips.filter((t) => at.get(t.code) === d), full = here.length > DAY_CAPACITY, k = `${r.job}|${d}`, weekend = [0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());
                      return (
                        <td key={d} onDragOver={canChange ? (e) => { e.preventDefault(); setOver(k); } : undefined} onDragLeave={() => setOver('')} onDrop={canChange ? (e) => { e.preventDefault(); setOver(''); move(e.dataTransfer.getData('text/plain'), d); } : undefined}
                          className={`h-[58px] border-s border-border p-1 align-top ${over === k ? 'bg-gold/25' : full ? 'bg-danger/10' : weekend ? 'bg-surface-2/60' : ''}`}>
                          {full && <span className="block px-1 pb-1 text-[11px] font-semibold text-danger">{tx('{n} vehicles', { n: here.length })}</span>}
                          {here.map((t) => (
                            <button key={t.code} type="button" draggable={canChange} onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.code); e.dataTransfer.effectAllowed = 'move'; }} onClick={() => setOpen(t)} title={`${t.origin} → ${t.destination}\n${t.cargo}\n${tons(t.kg)}, ${tx('Needed on site')}: ${shortDay(t.ros)}`}
                              className={`mb-1 block w-full rounded-md px-2 py-1.5 text-start text-[12px] leading-tight shadow-sm ${late(t) ? 'bg-danger text-white' : t.oog ? 'bg-gold/45' : 'bg-surface-2'}`}>
                              <span className="block truncate font-medium">{(t.cargo || t.origin).split(',')[0]}</span><span className="block truncate opacity-80">{t.slot ? `${tx('agreed')}, ` : ''}{t.origin}, {tons(t.kg)}</span>
                            </button>))}
                        </td>);
                    })}
                  </tr>))}
                {rows.length > 0 && <tr><th scope="row" className="px-4 py-3 text-start font-medium text-muted">{tx('Total')}</th>{days.map((d) => <td key={d} className="border-s border-border text-center text-[14px] font-semibold tabular-nums">{seen.filter((t) => at.get(t.code) === d).length || '·'}</td>)}</tr>}
              </tbody>
            </table>
            {!rows.length && <Empty compact title={tx('No arrivals planned in these days')} />}
          </div>
          <p className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border px-4 py-3 text-[12px] text-muted">
            {([['bg-danger', tx('after the date needed on site')], ['bg-gold/45', tx('oversize cargo')], ['bg-danger/10 border border-danger/40', tx('more vehicles than the site can unload')]] as const).map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${c}`} />{l}</span>)}
            {canChange && <span>{tx('Drag a box to another day to agree a new unloading day.')}</span>}
          </p>
        </section>
        <div role="status">{(busy || note) && <p className="card ink fixed bottom-20 end-4 z-30 max-w-[420px] px-4 py-3 text-[13px] sm:bottom-6 sm:end-6">{busy ? tx('Saving…') : note}</p>}</div>
        {noDate.length > 0 && <section className="card overflow-hidden"><div className="border-b border-border p-4"><h2 className="text-[16px] font-semibold">{tx('{n} vehicles without a valid date', { n: noDate.length })}</h2><p className="text-[12px] text-muted">{tx('Their estimated arrival has passed and they are not at the site yet. Ask the carrier for a new date.')}</p></div>
          <DataTable label={tx('Vehicles without a valid date')} maxH="max-h-[360px]" cols={[cols.trip, { key: 'site', head: tx('Site'), sort: (t) => name(t.job), cell: (t) => name(t.job) }, cols.status, cols.place, { key: 'said', head: tx('Last date given'), sort: (t) => t.eta, cell: (t) => <span className="whitespace-nowrap">{shortDay(t.eta)}</span> }, cols.margin, cols.cargo]} rows={[...noDate].sort((a, b) => (margin(a, today) ?? 999) - (margin(b, today) ?? 999)).map((t) => ({ ...t, id: t.code }))} onOpen={setOpen} /></section>}
      </div>
      {picked && <TripDrawer t={picked} today={today} project={name(picked.job)} onClose={() => setOpen(null)}>
        {canChange && picked.status !== 'ARRIVED' && <div className="mt-6 rounded-xl border border-border p-4"><label className="label" htmlFor="slot">{tx('Agreed unloading day')}</label>
          <div className="mt-1 flex flex-wrap items-center gap-2"><input id="slot" type="date" className="input w-auto" min={today} max={addDays(today, 365)} value={picked.slot ?? ''} onChange={(e) => e.target.value >= today && move(picked.code, e.target.value)} />{picked.slot && <button type="button" className="btn-ghost" onClick={() => move(picked.code, null)}>{tx('Use the estimated arrival')}</button>}</div></div>}
      </TripDrawer>}
    </div>
  );
}
