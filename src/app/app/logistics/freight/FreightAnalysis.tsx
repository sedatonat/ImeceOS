'use client';
import { useMemo, useState } from 'react';
import { Empty, Pill } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { freightRows, overpaid, priced, type FreightRow, type Trip } from '@/lib/logistics-pages';
import { percent, total, type ProjectName } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { DataTable, ProjectSelect, useUrlState, type Col } from '../../supply-chain/parts';
import { LTL } from '../../tracking/calc';
import { euro, tons, TripDrawer } from '../parts';

/** A round step that gives about four grid lines. */
const step = (max: number) => { const p = 10 ** Math.floor(Math.log10(max / 4)); return [1, 2, 5, 10].map((m) => m * p).find((s) => max / s <= 5)!; };
const marks = (max: number) => { const s = step(max); return Array.from({ length: Math.floor(max / s) }, (_, i) => (i + 1) * s); };

/** Every trip is a dot: distance against price per km. Expensive means dearer than its peers: same lane, same load type. */
export default function FreightAnalysis({ trips, projects, today }: { trips: Trip[]; projects: ProjectName[]; today: string }) {
  const [project, setProject] = useUrlState('project');
  const [load, setLoad] = useUrlState('load');
  const [by, setBy] = useUrlState('by');
  const [pick, setPick] = useState('');
  const [open, setOpen] = useState<Trip | null>(null);
  // Peers come from all trips, so choosing a project does not change what counts as expensive.
  const base = useMemo(() => priced(trips), [trips]);
  const all = base.filter((t) => (!project || t.job === project) && (!load || t.load === load));
  const name = (job: string) => projects.find((p) => p.job === job)?.name ?? job;
  const groupOf = (t: Trip) => (by ? t.carrier : t.lane), rows = freightRows(all, groupOf);
  const sum = total(all, (t) => t.freight), save = overpaid(all), over = all.filter((t) => t.over), alone = all.filter((t) => t.peer === null).length;
  const maxKm = Math.max(1, ...all.map((t) => t.km)) * 1.04, maxRate = Math.max(0.1, ...all.map((t) => t.rate)) * 1.06, avg = sum / Math.max(1, total(all, (t) => t.km));
  const y = (r: number) => Math.sqrt(r / maxRate) * 100; // part loads and oversize loads differ tenfold: the root keeps both readable
  const cols: Col<FreightRow>[] = [
    { key: 'name', head: by ? tx('Carrier') : tx('Lane'), sort: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'n', head: tx('Trips'), num: true, sort: (r) => r.n, cell: (r) => r.n },
    { key: 'km', head: by ? tx('Average distance') : tx('Distance'), num: true, sort: (r) => r.km, cell: (r) => `${fmtNum(r.km)} km` },
    { key: 'pk', head: tx('€ per km'), num: true, sort: (r) => r.perKm, cell: (r) => euro(r.perKm, 2) },
    { key: 'pt', head: tx('€ per ton'), num: true, sort: (r) => r.perTon, cell: (r) => (r.perTon === null ? '—' : euro(r.perTon)) },
    { key: 'mm', head: tx('Cheapest – dearest, per km'), num: true, sort: (r) => r.max - r.min, cell: (r) => `${euro(r.min, 2)} – ${euro(r.max, 2)}` },
    ...(!by ? [] : [{ key: 'ix', head: tx('Against peers'), num: true, sort: (r) => r.index, cell: (r) => (r.index === null ? <span className="text-muted">—</span> : <Pill dot={false} tone={r.index > 105 ? 'warn' : r.index < 95 ? 'ok' : 'muted'}>{`${r.index > 100.05 ? '+' : ''}${percent(r.index - 100, 1)}`}</Pill>) } satisfies Col<FreightRow>]),
    { key: 'f', head: tx('Total'), num: true, sort: (r) => r.freight, cell: (r) => euro(r.freight) },
  ];
  return (
    <div>
      <PageTitle title={tx('Freight analysis')} sub={tx('{n} trips, {s} freight in total', { n: all.length, s: euro(sum) })}>
        <select className="input w-auto" value={load} onChange={(e) => setLoad(e.target.value)} aria-label={tx('Load type')}><option value="">{tx('All load types')}</option>{[...new Set(base.map((t) => t.load))].filter(Boolean).map((l) => <option key={l} value={l}>{LTL[l] ?? l}</option>)}</select>
        <ProjectSelect projects={projects} value={project} onChange={setProject} />
      </PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_290px]">
          <section className="card p-4" aria-label={tx('Price per km against distance')}>
            <h2 className="text-[16px] font-semibold">{tx('Price per km')}</h2>
            {!all.length ? <Empty compact title={tx('No trips with a freight amount')} /> : <>
              <div className="relative ms-10 mt-4 h-[380px] text-[12px]">
                {[0, 0.5, 1, 2, 5, 10, 20, 50].filter((r) => r < maxRate && (r !== 0.5 || maxRate < 4)).map((r) => <span key={r} aria-hidden className="absolute inset-x-0 border-t border-border" style={{ bottom: `${y(r)}%` }}><span className="absolute -top-2 w-9 text-end text-muted" style={{ insetInlineStart: -42 }}>{euro(r, r % 1 ? 1 : 0)}</span></span>)}
                <span aria-hidden className="absolute inset-x-0 border-t border-dashed border-ink" style={{ bottom: `${y(avg)}%` }}><span className="absolute -top-[19px] end-0 rounded bg-surface/90 px-1 font-semibold">{tx('average {n}', { n: euro(avg, 2) })}</span></span>
                {all.map((t) => { const d = 8 + Math.sqrt(t.kg / 1000) * 1.3, dim = pick && groupOf(t) !== pick; return (
                  <button key={t.code} type="button" onClick={() => setOpen(t)} aria-label={`${t.origin} → ${t.destination}, ${euro(t.rate, 2)}`} title={`${t.origin} → ${t.destination}\n${euro(t.rate, 2)} / km${t.peer ? `, ${tx('peers')}: ${euro(t.peer, 2)}` : ''}\n${LTL[t.load] ?? t.load}, ${tons(t.kg)}, ${euro(t.freight)}`}
                    className={`absolute -translate-x-1/2 translate-y-1/2 rounded-full border border-surface shadow-sm hover:z-10 hover:scale-125 ${t.over ? 'bg-gold' : 'bg-ink/60'} ${dim ? 'opacity-10' : ''}`} style={{ left: `${(t.km / maxKm) * 100}%`, bottom: `${y(t.rate)}%`, width: d, height: d }} />); })}
              </div>
              <div aria-hidden className="relative ms-10 mt-2 h-5 text-[12px] text-muted">{marks(maxKm).map((k) => <span key={k} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${(k / maxKm) * 100}%` }}>{fmtNum(k, 0)} km</span>)}</div>
              <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted"><span className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-full bg-gold" />{tx('more than 10% dearer than its peers')}</span><span className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-full bg-ink/60" />{tx('normal')}</span><span>{tx('Dot size: weight')}</span></p>
            </>}
          </section>
          <aside className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
            <section className="card ink p-5"><p className="text-[13px] opacity-80">{tx('If the dear trips had cost what their peers cost')}</p><p className="my-2 text-[32px] font-semibold leading-none tracking-[-0.02em]">{euro(save)}</p><p className="text-[13px]">{tx('could have been saved on {n} trips, {p} of all freight.', { n: over.length, p: percent(sum ? (save / sum) * 100 : 0, 1) })}</p></section>
            <section className="card space-y-2 p-4 text-[13px] text-muted"><p>{tx('Peers are trips on the same lane with the same load type. Part loads are not compared with full loads.')}</p>{alone > 0 && <p>{tx('{n} trips have fewer than three such trips, so they are never called expensive.', { n: alone })}</p>}</section>
          </aside>
        </div>
        {over.length > 0 && <section className="card overflow-hidden"><h2 className="border-b border-border p-4 text-[16px] font-semibold">{tx('Dearest trips against their peers')}</h2>
          <DataTable label={tx('Dearest trips against their peers')} maxH="max-h-[320px]" onOpen={setOpen} rows={[...over].sort((a, b) => (b.rate - b.peer!) * b.km - (a.rate - a.peer!) * a.km).map((t) => ({ ...t, id: t.code }))} cols={[
            { key: 't', head: tx('Trip'), sort: (t) => t.lane, cell: (t) => <><span className="block font-medium">{t.lane}</span><span className="block text-[12px] text-muted">{t.code}</span></> },
            { key: 'c', head: tx('Carrier'), sort: (t) => t.carrier, cell: (t) => t.carrier ?? '—' }, { key: 'l', head: tx('Load type'), sort: (t) => t.load, cell: (t) => LTL[t.load] ?? t.load },
            { key: 'r', head: tx('€ per km'), num: true, sort: (t) => t.rate, cell: (t) => euro(t.rate, 2) }, { key: 'p', head: tx('Peers'), num: true, sort: (t) => t.peer, cell: (t) => euro(t.peer!, 2) },
            { key: 'x', head: tx('Extra paid'), num: true, sort: (t) => (t.rate - t.peer!) * t.km, cell: (t) => <b className="font-semibold">{euro((t.rate - t.peer!) * t.km)}</b> }]} /></section>}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4"><h2 className="text-[16px] font-semibold">{by ? tx('By carrier') : tx('By lane')}</h2><div className="flex gap-1.5" role="group" aria-label={tx('Group by')}>{[['', tx('Lane')], ['carrier', tx('Carrier')]].map(([v, l]) => <button key={v} type="button" aria-pressed={by === v} onClick={() => { setBy(v); setPick(''); }} className={by === v ? 'btn-gold' : 'btn-ghost'}>{l}</button>)}</div></div>
          <DataTable key={by} label={by ? tx('By carrier') : tx('By lane')} cols={cols} rows={rows} onOpen={(r) => setPick(pick === r.name ? '' : r.name)} />
          <p className="border-t border-border px-4 py-3 text-[12px] text-muted">{pick ? <>{tx('Marked on the chart: {n}', { n: pick })} <button type="button" className="ms-2 text-gold hover:underline" onClick={() => setPick('')}>{tx('Clear')}</button></> : tx('Click a row to mark its trips on the chart.')}</p>
        </section>
      </div>
      {open && <TripDrawer t={open} today={today} project={name(open.job)} onClose={() => setOpen(null)} />}
    </div>
  );
}
