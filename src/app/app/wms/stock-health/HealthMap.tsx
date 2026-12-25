'use client';
import { useMemo, useState } from 'react';
import { Empty } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { percent, shortUsd, total } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { ZONE, ZONE_TEXT, ZONES, type Stock, type Warehouse, type Zone } from '@/lib/wms-pages';
import { PageTitle } from '../../supply-chain/PageTitle';
import { DataTable, useUrlState } from '../../supply-chain/parts';
import { stockCols, StockDrawer, WarehouseSelect, ZONE_DOT } from '../parts';

const FLOOR = 100, IDLE_AT = 84;
const TICKS: [number, () => string][] = [[7, () => tx('{n} days', { n: 7 })], [30, () => tx('{n} days', { n: 30 })], [90, () => tx('{n} days', { n: 90 })], [365, () => tx('1 year')]];
/** Left edge 1 day, right edge 1,000 days; the idle band starts at 84 %. */
const x = (cover: number) => (Math.log10(Math.min(1000, Math.max(1, cover))) / 3) * (IDLE_AT - 2);
/** A steady place inside the idle band, so points do not jump when the filter changes. */
const spread = (id: string) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 997; return IDLE_AT + 1.5 + (h / 997) * (100 - IDLE_AT - 3); };

/** Every dot is one material in one warehouse: how long it lasts against what it is worth. */
export default function HealthMap({ stock, warehouses }: { stock: Stock[]; warehouses: Warehouse[] }) {
  const [at, setAt] = useUrlState('warehouse');
  const [zoneKey, setZone] = useUrlState('zone', 'excess');
  const [open, setOpen] = useState<Stock | null>(null);
  const names = useMemo(() => new Map(warehouses.map((w) => [w.id, w.name])), [warehouses]), name = (id: string) => names.get(id) ?? '—';
  const rows = useMemo(() => stock.filter((s) => !at || s.wh === at), [stock, at]), zone: Zone = ZONES.find((z) => z === zoneKey) ?? 'excess';
  const seesPrice = rows.some((s) => s.usd !== null), sum = total(rows, (s) => s.usd), c = stockCols(name);
  const zones = ZONES.map((z) => { const own = rows.filter((s) => s.zone === z); return { z, own, usd: total(own, (s) => s.usd) }; });
  const list = [...rows.filter((s) => s.zone === zone)].sort((a, b) => (zone === 'short' ? a.cover! - a.lead - (b.cover! - b.lead) : (b.usd ?? 0) - (a.usd ?? 0)));
  const priced = rows.filter((s) => (s.usd ?? 0) > 0), max = Math.log10(Math.max(FLOOR * 10, ...priced.map((s) => s.usd!))), y = (usd: number) => 3 + ((Math.log10(Math.max(FLOOR, usd)) - 2) / (max - 2)) * 93;
  return (
    <div>
      <PageTitle title={tx('Stock health')} sub={`${tx('{n} materials', { n: fmtNum(rows.length, 0) })}, ${shortUsd(seesPrice ? sum : null)}`}><WarehouseSelect all warehouses={warehouses} value={at} onChange={setAt} /></PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <section className="card overflow-hidden">
          <div className="grid grid-cols-2 border-b border-border lg:grid-cols-4">{zones.map(({ z, own, usd }) => (
            <button key={z} type="button" aria-pressed={z === zone} onClick={() => setZone(z)} className={`border-b-4 p-4 text-start ${z === zone ? 'border-gold bg-surface-2' : 'border-transparent hover:bg-surface-2/60'}`}>
              <span className="flex items-center gap-2 text-[13px] font-medium"><i aria-hidden className={`h-2.5 w-2.5 rounded-full ${ZONE_DOT[z]}`} />{ZONE[z]}</span>
              <span className="mt-1 flex flex-wrap items-baseline gap-x-2"><b className="text-[22px] font-semibold tabular-nums">{seesPrice ? shortUsd(usd) : own.length}</b><span className="text-[12px] text-muted">{tx('{n} materials', { n: own.length })}{sum > 0 && `, ${percent((usd / sum) * 100)}`}</span></span>
            </button>))}</div>
          {priced.length > 0 ? (
            <div className="p-4 sm:p-6">
              <p className="mb-2 text-[12px] text-muted">{tx('Up: worth more. Right: lasts longer.')}</p>
              <div className="flex">
                <div aria-hidden className="relative w-12 shrink-0 text-[12px] text-muted">{[1e3, 1e4, 1e5, 1e6].filter((v) => Math.log10(v) <= max).map((v) => <span key={v} className="absolute end-2 translate-y-1/2 whitespace-nowrap" style={{ bottom: `${y(v)}%` }}>{shortUsd(v)}</span>)}</div>
                <div className="relative h-[340px] min-w-0 flex-1 border-b border-s border-border sm:h-[400px]" dir="ltr">
                  {[1e3, 1e4, 1e5, 1e6].filter((v) => Math.log10(v) <= max).map((v) => <i key={v} aria-hidden className="absolute inset-x-0 border-t border-border/50" style={{ bottom: `${y(v)}%` }} />)}
                  {TICKS.map(([d]) => <i key={d} aria-hidden className={`absolute inset-y-0 border-s ${d === 90 ? 'border-muted' : 'border-border/60'}`} style={{ left: `${x(d)}%` }} />)}
                  <i aria-hidden className="absolute inset-y-0 end-0 rounded-md bg-surface-2" style={{ left: `${IDLE_AT}%` }} />
                  {[...priced].sort((a, b) => +(a.zone === zone) - +(b.zone === zone)).map((s) => (
                    <button key={s.id} type="button" tabIndex={-1} aria-hidden onClick={() => setOpen(s)} title={`${s.item.description}\n${name(s.wh)}\n${shortUsd(s.usd)}, ${s.cover === null ? tx('no issue in the last 90 days') : tx('lasts {n} days', { n: fmtNum(Math.round(s.cover), 0) })}`}
                      className={`absolute -translate-x-1/2 translate-y-1/2 rounded-full border border-surface ${ZONE_DOT[s.zone]} ${s.zone === zone ? 'h-3 w-3 opacity-90 hover:h-4 hover:w-4' : 'h-2 w-2 opacity-35'}`} style={{ left: `${s.cover === null ? spread(s.id) : x(s.cover)}%`, bottom: `${y(s.usd!)}%` }} />))}
                </div>
              </div>
              <div aria-hidden className="relative ms-12 mt-1.5 h-9 text-[12px] text-muted" dir="ltr">{TICKS.map(([d, t]) => <span key={d} className={`absolute -translate-x-1/2 whitespace-nowrap ${d === 30 ? 'max-sm:hidden' : ''}`} style={{ left: `${x(d)}%` }}>{t()}</span>)}<span className="absolute end-0 text-center leading-tight" style={{ left: `${IDLE_AT}%` }}>{tx('no issue')}</span></div>
            </div>) : <Empty compact title={rows.length ? tx('The chart needs the right to see prices') : tx('Nothing is in stock yet')} />}
        </section>
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border p-4"><h2 className="text-[16px] font-semibold">{ZONE[zone]}</h2><span className="text-[12px] text-muted">{ZONE_TEXT[zone]}</span></div>
          <DataTable cols={[c.item, c.wh, c.abc, c.qty, c.daily, c.cover, c.issued, c.usd]} rows={list} onOpen={setOpen} label={ZONE[zone]} empty={tx('No material in this group')} />
        </section>
      </div>
      {open && <StockDrawer s={open} warehouse={name(open.wh)} onClose={() => setOpen(null)} />}
    </div>
  );
}
