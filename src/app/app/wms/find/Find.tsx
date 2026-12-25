'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Empty } from '@/components/ui';
import { fmtMoney } from '@/lib/format';
import { addDays, monthName, shortDay, STATION, total, type ProjectName, type SupplyLine } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { fold, matches, zoneOf, type Material, type Stock, type Warehouse } from '@/lib/wms-pages';
import { LineDrawer, useUrlState } from '../../supply-chain/parts';
import { amount, Cover, newRequest, shelfList, StockDrawer } from '../parts';

const SHOWN = 12;

/** One search box; one material's whole story: where it is, how long it lasts, what is coming, how it is used. */
export default function Find({ items, stock, warehouses, lines, projects, today }: { items: Material[]; stock: Stock[]; warehouses: Warehouse[]; lines: SupplyLine[]; projects: ProjectName[]; today: string }) {
  const [q, setQ] = useUrlState('q');
  const [key, setKey] = useUrlState('item');
  const [place, setPlace] = useState<Stock | null>(null);
  const [line, setLine] = useState<SupplyLine | null>(null);
  // Used in the most warehouses first, then by ABC class.
  const popular = useMemo(() => { const n = new Map<string, number>(); for (const s of stock) if (s.daily > 0) n.set(s.item.key, (n.get(s.item.key) ?? 0) + 1); return [...items].sort((a, b) => (n.get(b.key) ?? 0) - (n.get(a.key) ?? 0) || a.abc.localeCompare(b.abc)); }, [items, stock]);
  const found = q.trim() ? items.filter((i) => matches(i.description, q)) : popular, item = found.find((i) => i.key === key) ?? (q.trim() ? undefined : items.find((i) => i.key === key)) ?? found[0];
  const name = (id: string) => warehouses.find((w) => w.id === id)?.name ?? '—', project = (job: string | null) => projects.find((p) => p.job === job)?.name ?? job ?? '—';
  const where = item ? stock.filter((s) => s.item.key === item.key).sort((a, b) => b.qty - a.qty) : [], most = Math.max(1, ...where.map((s) => s.qty));
  const coming = item ? lines.filter((l) => fold(l.description) === fold(item.description)).sort((a, b) => a.left - b.left) : [];
  const all = total(where, (s) => s.qty), daily = total(where, (s) => s.daily), free = all - total(where, (s) => s.held), cover = daily > 0 ? free / daily : null;
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(`${today.slice(0, 7)}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 11 + i); const ym = d.toISOString().slice(0, 7); return { ym, n: Math.max(0, item?.months[ym] ?? 0) }; }), peak = Math.max(1, ...months.map((m) => m.n));
  const chips = item && !found.slice(0, SHOWN).includes(item) ? [item, ...found.slice(0, SHOWN - 1)] : found.slice(0, SHOWN);
  return (
    <div className="mx-auto max-w-[1180px] p-4 sm:p-6">
      <h1 className="mb-3 mt-2 text-[26px] font-semibold tracking-[-0.02em]">{tx('Which material are you looking for?')}</h1>
      <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('For example cable, concrete, pipe')} aria-label={tx('Search a material')} className="input !min-h-[58px] w-full !px-5 !text-[19px]" />
      <p className="mt-3 text-[12px] text-muted" role="status">{!q.trim() ? tx('Used in the most warehouses') : found.length ? tx('{n} materials found', { n: found.length }) : tx('No material with this name')}</p>
      <div className="mb-6 mt-2 flex flex-wrap gap-2">{chips.map((i) => <button key={i.key} type="button" aria-pressed={i === item} onClick={() => setKey(i.key)} className={i === item ? 'btn-gold' : 'btn-ghost'}>{i.description}</button>)}</div>
      {item && (
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-end gap-x-9 gap-y-4 border-b border-border p-5">
            <div className="min-w-[220px] flex-1"><h2 className="text-[22px] font-semibold leading-tight">{item.description}</h2><p className="mt-1 text-[13px] text-muted">{tx('Class {c}', { c: item.abc })}, {tx('in {n} warehouses', { n: where.length })}</p></div>
            <div><p className="text-[12px] text-muted">{tx('Total stock')}</p><p className="text-[26px] font-semibold tabular-nums">{amount(all, item.unit)}</p></div>
            <div><p className="text-[12px] text-muted">{tx('Lasts')}</p><p className="text-[20px] font-semibold"><Cover s={{ cover, zone: cover === null ? 'idle' : zoneOf(cover, 0) }} /></p></div>
            <div><p className="text-[12px] text-muted">{tx('Latest price')}</p><p className="text-[20px] font-semibold tabular-nums">{item.price === null ? '—' : `$${fmtMoney(item.price)}`}</p></div>
            <Link href={newRequest(item)} className="btn-gold">{tx('Open a requisition')}</Link>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="border-border lg:border-e"><h3 className="px-5 pb-1 pt-4 text-[16px] font-semibold">{tx('Where is it?')}</h3>
              {where.length ? <ul className="divide-y divide-border">{where.map((s) => (
                <li key={s.id}><button type="button" onClick={() => setPlace(s)} className="grid w-full grid-cols-[minmax(0,1fr)_auto_84px] items-center gap-3 px-5 py-2.5 text-start text-[13px] hover:bg-surface-2/60 sm:grid-cols-[minmax(0,1fr)_120px_96px_84px]">
                  <span className="min-w-0"><span className="block truncate font-medium">{name(s.wh)}</span><span className="block truncate text-[12px] text-muted">{shelfList(s)}</span></span>
                  <span aria-hidden className="track hidden h-2.5 overflow-hidden rounded-full sm:block"><span className="block h-full rounded-full bg-ink/70" style={{ width: `${(s.qty / most) * 100}%` }} /></span>
                  <b className="whitespace-nowrap text-end font-semibold tabular-nums">{amount(s.qty, item.unit)}</b><span className="text-end"><Cover s={s} /></span></button></li>))}</ul> : <Empty compact title={tx('Not in stock anywhere')} />}
            </div>
            <div className="border-t border-border lg:border-t-0">
              <div className="flex items-baseline justify-between px-5 pb-1 pt-4"><h3 className="text-[16px] font-semibold">{tx('What is coming?')}</h3><span className="text-[12px] text-muted">{tx('{n} lines', { n: coming.length })}</span></div>
              {coming.length ? <ul className="max-h-[270px] divide-y divide-border overflow-y-auto">{coming.map((l) => (
                <li key={l.id}><button type="button" onClick={() => setLine(l)} className="flex w-full items-center justify-between gap-3 px-5 py-2.5 text-start text-[13px] hover:bg-surface-2/60"><span className="min-w-0"><span className="block font-medium">{amount(l.qty, l.unit)}</span><span className="block truncate text-[12px] text-muted">{project(l.job)}, {STATION[l.station]}</span></span><span className="shrink-0 text-end text-[12px]"><span className="block text-muted">{tx('estimated')}</span>{shortDay(addDays(today, l.left))}</span></button></li>))}</ul> : <Empty compact title={tx('Nothing on order or on the way')} />}
              <div className="border-t border-border p-5"><h3 className="text-[16px] font-semibold">{tx('Use per month')}</h3><p className="text-[12px] text-muted">{tx('Issues to site, {u}. The last month is not over yet.', { u: item.unit })}</p>
                <ol className="mt-3 flex items-end gap-1.5" aria-label={tx('Use per month')}>{months.map((m, i) => <li key={m.ym} title={`${monthName(m.ym, 'long')}: ${amount(m.n, item.unit)}`} className="min-w-0 flex-1 text-center text-[11px] text-muted"><span className="flex h-[92px] items-end"><i className={`w-full rounded-t-sm ${i === 11 ? 'bg-muted/50' : 'bg-ink/75'}`} style={{ height: `${(m.n / peak) * 100}%` }} /></span>{monthName(m.ym)}</li>)}</ol></div>
            </div>
          </div>
        </section>)}
      {place && <StockDrawer s={place} warehouse={name(place.wh)} onClose={() => setPlace(null)} />}
      {line && <LineDrawer l={line} today={today} project={project(line.job)} onClose={() => setLine(null)} />}
    </div>
  );
}
