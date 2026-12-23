'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AbcBadge } from '@/components/AbcBadge';
import { Empty } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { percent, shortDay, shortUsd, total, weekday } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { countCell, countQueue, workDays, type Abc, type CountCell, type CountEvery, type Stock, type Warehouse } from '@/lib/wms-pages';
import { PageTitle } from '../../supply-chain/PageTitle';
import { useUrlState } from '../../supply-chain/parts';
import { shelfList, StockDrawer, WarehouseSelect } from '../parts';

const CLASSES: Abc[] = ['A', 'B', 'C'];
const tone = (c: CountCell, limit: number) => { const r = c.days === null ? 9 : c.days / limit; return r > 3 ? 'bg-gold/70' : r > 1.5 ? 'bg-gold/45' : r > 1 ? 'bg-gold/20' : 'bg-ok/20'; };

/** How old the counts are, and a plan for the next two weeks that follows the daily capacity. */
export default function CountProgramme({ stock, warehouses, every, today }: { stock: Stock[]; warehouses: Warehouse[]; every: CountEvery; today: string }) {
  const [at, setAt] = useUrlState('warehouse');
  const [capText, setCap] = useUrlState('perday', '12');
  const [day, setDay] = useState('');
  const [open, setOpen] = useState<Stock | null>(null);
  const cap = Math.min(40, Math.max(4, Number(capText) || 12)), name = (id: string) => warehouses.find((w) => w.id === id)?.name ?? '—';
  const rows = useMemo(() => stock.filter((s) => !at || s.wh === at), [stock, at]), queue = useMemo(() => countQueue(rows, every, today), [rows, every, today]);
  const plan = useMemo(() => workDays(today).map((d, i) => ({ d, rows: queue.slice(i * cap, (i + 1) * cap) })), [queue, cap, today]), sel = plan.find((p) => p.d === day) ?? plan[0];
  const never = rows.filter((r) => !r.counted).length, done = queue.slice(0, plan.length * cap), value = total(rows, (r) => r.usd);
  return (
    <div>
      <PageTitle title={tx('Count programme')} sub={tx('{n} of {t} materials were never counted, {d} are due', { n: fmtNum(never, 0), t: fmtNum(rows.length, 0), d: fmtNum(queue.length, 0) })}>
        <WarehouseSelect all warehouses={warehouses} value={at} onChange={(v) => { setAt(v); setDay(''); }} /><Link href="/app/warehouse/sayim" className="btn-gold">{tx('Go to counting')}</Link>
      </PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <section className="card overflow-hidden"><div className="border-b border-border p-4"><h2 className="text-[16px] font-semibold">{tx('Days since the last count, on average')}</h2><p className="text-[12px] text-muted">{tx('Green is within the target; the darker the orange, the longer ago.')}</p></div>
            <div className="overflow-x-auto"><table className="tbl min-w-full">
              <thead><tr><th>{tx('Warehouse')}</th>{CLASSES.map((k) => <th key={k} className="!text-center">{tx('Class {c}', { c: k })}<span className="block whitespace-nowrap text-[11px] font-normal">{tx('target {n} days', { n: every[k] })}</span></th>)}<th className="!text-end">{tx('Never counted')}</th></tr></thead>
              <tbody>{warehouses.filter((w) => !at || w.id === at).map((w) => { const own = stock.filter((s) => s.wh === w.id); return (
                <tr key={w.id}><td className="font-medium">{w.name}</td>{CLASSES.map((k) => { const c = countCell(own.filter((s) => s.item.abc === k), today); return <td key={k} className="!p-1">{c.n > 0 && <span className={`block rounded-md px-2 py-1.5 text-center ${tone(c, every[k])}`}><b className="font-semibold tabular-nums">{c.days === null ? tx('never') : Math.round(c.days)}</b><span className="block whitespace-nowrap text-[11px]">{tx('{n} materials', { n: c.n })}</span></span>}</td>; })}<td className="text-end tabular-nums">{own.filter((s) => !s.counted).length}</td></tr>); })}</tbody>
            </table></div>
          </section>
          <div className="space-y-5">
            <section className="card ink p-5">
              <label className="block"><span className="flex justify-between text-[14px]"><span>{tx('Materials to count per day')}</span><b className="text-[18px] font-semibold tabular-nums">{cap}</b></span>
                <input type="range" min={4} max={40} step={2} value={cap} onChange={(e) => setCap(e.target.value)} className="my-3 w-full accent-gold" /></label>
              <p className="text-[14px] leading-relaxed">{queue.length ? tx('At this pace {n} materials are counted in two weeks. All that are due take {d} working days.', { n: done.length, d: Math.ceil(queue.length / cap) }) : tx('Nothing is due for counting.')}{value > 0 && done.length > 0 && ` ${tx('That checks {p} of the stock value.', { p: percent((total(done, (r) => r.usd) / value) * 100) })}`}</p>
            </section>
            <section className="card overflow-hidden"><h2 className="border-b border-border p-4 text-[16px] font-semibold">{tx('Count list for {d}', { d: `${weekday(sel.d)}, ${shortDay(sel.d)}` })}</h2>
              <ul className="max-h-[360px] divide-y divide-border overflow-y-auto">{sel.rows.map((s) => (
                <li key={s.id}><button type="button" onClick={() => setOpen(s)} className="flex w-full items-center gap-3 px-4 py-2.5 text-start text-[13px] hover:bg-surface-2/60"><AbcBadge cls={s.item.abc} /><span className="min-w-0 flex-1"><span className="block font-medium">{s.item.description}</span><span className="block text-[12px] text-muted">{name(s.wh)}, {shelfList(s)}</span></span><span className="shrink-0 text-end tabular-nums">{shortUsd(s.usd)}<span className="block text-[12px] text-muted">{s.counted ? shortDay(s.counted) : tx('never')}</span></span></button></li>))}
                {!sel.rows.length && <li><Empty compact title={tx('Nothing left to count on this day')} /></li>}</ul>
            </section>
          </div>
        </div>
        <section className="card p-4"><h2 className="mb-3 text-[16px] font-semibold">{tx('The next two weeks')}</h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5 2xl:grid-cols-10">{plan.map((p) => (
            <li key={p.d}><button type="button" aria-pressed={p === sel} onClick={() => setDay(p.d)} className={`w-full rounded-lg p-3 text-start ${p === sel ? 'card ink' : 'bg-surface-2 hover:bg-surface-2/60'}`}><span className="block whitespace-nowrap text-[12px]">{weekday(p.d)} {shortDay(p.d)}</span><b className="block text-[20px] font-semibold tabular-nums">{p.rows.length}</b><span className="block text-[12px] opacity-80">{shortUsd(value > 0 ? total(p.rows, (r) => r.usd) : null)}</span></button></li>))}</ul>
          <p className="mt-3 text-[12px] text-muted">{tx('A suggestion: class A first, then what was never counted, then by value; warehouses take turns.')}</p>
        </section>
      </div>
      {open && <StockDrawer s={open} warehouse={name(open.wh)} onClose={() => setOpen(null)} />}
    </div>
  );
}
