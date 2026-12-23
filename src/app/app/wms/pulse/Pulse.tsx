'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { Empty, Pill } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { percent, shortDay, total, weekday } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { averageDay, direction, flow, MOVE_TYPE, pulse, type Move, type Warehouse } from '@/lib/wms-pages';
import { PageTitle } from '../../supply-chain/PageTitle';
import { DataTable, useUrlState, type Col } from '../../supply-chain/parts';
import { WarehouseSelect } from '../parts';

const HALF = 124;
const clock = (ts: string) => new Date(ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
const weekend = (day: string) => [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());

/** Goods in above the line, goods out below it, one column per day; a day opens its documents. */
export default function Pulse({ moves, warehouses, today }: { moves: Move[]; warehouses: Warehouse[]; today: string }) {
  const [at, setAt] = useUrlState('warehouse');
  const [picked, setDay] = useUrlState('day');
  const names = useMemo(() => new Map(warehouses.map((w) => [w.id, w.name])), [warehouses]), name = (id: string) => names.get(id) ?? '—';
  const days = useMemo(() => pulse(moves.filter((m) => !at || m.wh === at), today), [moves, at, today]);
  const sel = days.find((d) => d.day === picked) ?? [...days].reverse().find((d) => d.rows.length) ?? days[days.length - 1];
  const top = Math.max(1, ...days.flatMap((d) => [d.in, d.out])), avg = averageDay(days);
  const sites = warehouses.map((w) => ({ w, ...flow(moves.filter((m) => m.wh === w.id)) })).filter((s) => s.in + s.out > 0).sort((a, b) => b.in + b.out - a.in - a.out), widest = Math.max(1, ...sites.flatMap((s) => [s.in, s.out]));
  const cols: Col<Move>[] = [
    { key: 'number', head: tx('Document'), sort: (m) => m.number, cell: (m) => <Link href={`/app/warehouse/${m.id}`} className="whitespace-nowrap font-medium text-gold hover:underline">{m.number}</Link> },
    { key: 'type', head: tx('Type'), sort: (m) => MOVE_TYPE[m.type] ?? m.type, cell: (m) => <Pill dot={false} tone={direction(m.type) < 0 ? 'gold' : 'muted'}>{MOVE_TYPE[m.type] ?? m.type}</Pill> },
    { key: 'wh', head: tx('Warehouse'), sort: (m) => name(m.wh), cell: (m) => name(m.wh) },
    { key: 'items', head: tx('Material'), cell: (m) => <span className="block min-w-[180px]">{(m.items ?? []).slice(0, 2).join(', ')}{(m.items ?? []).length > 2 && ' …'}</span> },
    { key: 'lines', head: tx('Lines'), num: true, sort: (m) => m.lines, cell: (m) => m.lines },
    { key: 'vendor', head: tx('Vendor'), sort: (m) => m.vendor, cell: (m) => m.vendor ?? '—' },
    ...(sel.rows.some((m) => m.arrived) ? [{ key: 'gate', head: tx('Gate'), sort: (m: Move) => m.arrived, cell: (m: Move) => (m.arrived ? <span className="whitespace-nowrap">{clock(m.arrived)} – {m.entered ? clock(m.entered) : tx('waiting')}</span> : '—') }] : []),
  ];
  const key = (cls: string, text: string) => <span className="flex items-center gap-1.5"><i aria-hidden className={`h-2.5 w-3.5 rounded-sm ${cls}`} />{text}</span>;
  return (
    <div>
      <PageTitle title={tx('In and out pulse')} sub={tx('{a} to {b}, counted in document lines', { a: shortDay(days[0].day), b: shortDay(today) })}><WarehouseSelect all warehouses={warehouses} value={at} onChange={setAt} /></PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <section className="card p-4 sm:p-6">
          <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">{key('bg-ink/80', tx('In: {n} lines', { n: fmtNum(total(days, (d) => d.in), 0) }))}{key('bg-gold', tx('Out: {n} lines', { n: fmtNum(total(days, (d) => d.out), 0) }))}<span>{tx('Shaded: weekend')}</span></div>
          <div className="overflow-x-auto pb-1"><ol className="flex min-w-[720px]" aria-label={tx('Lines per day')}>{days.map((d, i) => { const text = `${weekday(d.day)} ${shortDay(d.day)}: ${tx('{i} in, {o} out', { i: d.in, o: d.out })}`; return (
            <li key={d.day} className="relative min-w-0 flex-1"><button type="button" title={text} aria-label={text} aria-pressed={d === sel} onClick={() => setDay(d.day)} className={`block w-full rounded px-px sm:px-0.5 ${d === sel ? 'bg-gold/25' : weekend(d.day) ? 'bg-surface-2' : 'hover:bg-surface-2/60'}`}>
              <span className="flex items-end" style={{ height: HALF }}><i className="w-full rounded-t-sm bg-ink/80" style={{ height: (d.in / top) * (HALF - 6) }} /></span><span className="block h-px bg-ink" /><span className="flex items-start" style={{ height: HALF }}><i className="w-full rounded-b-sm bg-gold" style={{ height: (d.out / top) * (HALF - 6) }} /></span>
            </button><span aria-hidden className="block h-5 text-[12px] text-muted">{i % 7 === 0 && <span className="absolute whitespace-nowrap">{shortDay(d.day)}</span>}</span></li>); })}</ol></div>
        </section>
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <section className="card overflow-hidden"><div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border p-4"><h2 className="text-[16px] font-semibold">{weekday(sel.day)}, {shortDay(sel.day)}</h2><span className="text-[12px] text-muted">{tx('{i} in, {o} out', { i: sel.in, o: sel.out })}{avg > 0 && `, ${tx('{p} of an average day', { p: percent(((sel.in + sel.out) / avg) * 100) })}`}</span></div>
            <DataTable cols={cols} rows={sel.rows} label={tx('Documents of the day')} empty={tx('No movement on this day')} maxH="max-h-[420px]" />
          </section>
          <section className="card p-4"><h2 className="text-[16px] font-semibold">{tx('By warehouse')}</h2><p className="mb-2 text-[12px] text-muted">{tx('Lines in and out over the whole period')}</p>
            {sites.length ? <ul className="text-[13px]">{sites.map((s) => (
              <li key={s.w.id}><button type="button" aria-pressed={at === s.w.id} onClick={() => setAt(at === s.w.id ? '' : s.w.id)} className={`w-full rounded-md px-2 py-1.5 text-start ${at === s.w.id ? 'pressed' : 'hover:bg-surface-2/60'}`}>
                <span className="block truncate font-medium">{s.w.name}</span>
                <span className="mt-1 grid grid-cols-2 gap-1"><span className="flex items-center justify-end gap-1.5 tabular-nums">{s.in}<i aria-hidden className="h-3 rounded-s-sm bg-ink/80" style={{ width: `${(s.in / widest) * 75}%` }} /></span><span className="flex items-center gap-1.5 tabular-nums"><i aria-hidden className="h-3 rounded-e-sm bg-gold" style={{ width: `${(s.out / widest) * 75}%` }} />{s.out}</span></span></button></li>))}</ul> : <Empty compact title={tx('No movement in this period')} />}
          </section>
        </div>
      </div>
    </div>
  );
}
