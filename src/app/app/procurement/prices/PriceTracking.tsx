'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Empty, Pill } from '@/components/ui';
import { pricesOf, type MarketPrice } from '@/lib/auction-links';
import { fmtDay, fmtNum } from '@/lib/format';
import { lastMonths, priceRows, type Material, type PriceRow } from '@/lib/procurement';
import { monthName, percent, shortUsd, total } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { DataTable, useUrlState, type Col } from '../../supply-chain/parts';

const money = (n: number) => `$${fmtNum(n, n < 100 ? 2 : 0)}`;
const signedPct = (n: number) => `${n > 0 ? '+' : ''}${percent(n, 1)}`;
const ALERT = 4; // % above or below the average that is worth a colour

/** Line over twelve months; months without a purchase are skipped. Drawn to fill its box, text stays outside. */
function Line({ row, months, className, w = 2 }: { row: PriceRow; months: string[]; className: string; w?: number }) {
  const span = row.max - row.min || 1, x = (m: string) => 2 + (months.indexOf(m) / (months.length - 1)) * 96, y = (v: number) => 94 - ((v - row.min) / span) * 88;
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
      <line x1="0" x2="100" y1={y(row.avg)} y2={y(row.avg)} className="stroke-muted" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      <polyline fill="none" className={className} strokeWidth={w} strokeLinejoin="round" vectorEffect="non-scaling-stroke" points={row.points.map((p) => `${x(p.month)},${y(p.price)}`).join(' ')} />
    </svg>
  );
}

/** Unit price of every material over the last year; the ones that cost more than their own average come first. */
export default function PriceTracking({ materials, savings, today, market }: { materials: Material[]; savings: { month: string; est: number; act: number }[]; today: string; /** prices that came out of auctions */ market: MarketPrice[] }) {
  const [key, setKey] = useUrlState('material');
  const [q, setQ] = useState('');
  const months = useMemo(() => lastMonths(today), [today]);
  const rows = useMemo(() => priceRows(materials), [materials]);
  const shown = rows.filter((r) => r.description.toLocaleLowerCase('tr').includes(q.trim().toLocaleLowerCase('tr')));
  const sel = rows.find((r) => r.key === key) ?? rows[0];
  if (!sel) return <div><PageTitle title={tx('Price tracking')} /><Empty title={tx('No prices to compare')} text={tx('A material appears once it was bought in at least five different months. Prices are visible only with the price permission.')} /></div>;
  const asked = pricesOf(market, sel.key), axis = { ...sel, min: Math.min(sel.min, ...asked.map((p) => p.price)), max: Math.max(sel.max, ...asked.map((p) => p.price)) }, span = axis.max - axis.min || 1;   // the price of an auction can lie outside the monthly averages
  const spot = (month: string, price: number) => ({ left: `${2 + (Math.max(0, months.indexOf(month)) / (months.length - 1)) * 96}%`, top: `${94 - ((price - axis.min) / span) * 88}%` });
  const saved = total(savings, (s) => s.est - s.act), estimate = total(savings, (s) => s.est), top = Math.max(1, ...savings.map((s) => Math.abs(s.est - s.act)));
  const cols: Col<PriceRow>[] = [
    { key: 'm', head: tx('Material'), sort: (r) => r.description, cell: (r) => <span className={r === sel ? 'font-semibold text-gold' : 'font-medium'}>{r.description}</span> },
    { key: 'l', head: tx('12 months'), cell: (r) => <span className="relative block h-7 w-[90px] 2xl:w-[130px]"><Line row={r} months={months} className={r.change > ALERT ? 'stroke-danger' : 'stroke-ink'} /></span> },
    { key: 'p', head: tx('Last price'), num: true, sort: (r) => r.last, cell: (r) => <span className="whitespace-nowrap">{money(r.last)}<span className="text-muted"> / {r.unit}</span></span> },
    { key: 'c', head: tx('Against average'), num: true, sort: (r) => r.change, cell: (r) => <Pill dot={false} tone={r.change > ALERT ? 'danger' : r.change < -ALERT ? 'ok' : 'muted'}>{signedPct(r.change)}</Pill> },
    { key: 'y', head: tx('Yearly purchases'), num: true, sort: (r) => r.usd, cell: (r) => shortUsd(r.usd) },
    { key: 'e', head: tx('Yearly effect'), num: true, sort: (r) => r.effect, cell: (r) => <span className={r.effect > 0 ? 'text-danger' : 'text-ok'}>{r.effect > 0 ? '+' : ''}{shortUsd(r.effect)}</span> },
  ];
  return (
    <div>
      <PageTitle title={tx('Price tracking')} sub={tx('Are we paying more for the same material? Prices in USD at the rate of the order date.')}><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Search material')} aria-label={tx('Search material')} className="input w-auto min-w-[220px]" /></PageTitle>
      <div className="grid items-start gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <section className="card overflow-hidden"><DataTable label={tx('Price tracking')} cols={cols} rows={shown} onOpen={(r) => setKey(r.key)} empty={tx('No material matches')} maxH="max-h-[760px]" /></section>
        <aside className="space-y-5 max-xl:order-first">
          <section className="card p-5">
            <h2 className="text-[17px] font-semibold">{sel.description}</h2>
            <p className="mt-1 text-[13px] text-muted">{tx('Average {a}, lowest {b}, highest {c}', { a: money(sel.avg), b: money(sel.min), c: money(sel.max) })}</p>
            <div className="ms-14 mt-5">
              <div className="relative h-[190px]" role="img" aria-label={tx('Unit price by month')}>
                {[axis.max, (axis.max + axis.min) / 2, axis.min].map((v, i) => <span key={i} aria-hidden className="absolute inset-x-0 border-t border-border" style={{ top: `${6 + ((axis.max - v) / span) * 88}%` }}><span className="absolute -top-2 w-12 text-end text-[12px] text-muted" style={{ insetInlineStart: -56 }}>{money(v)}</span></span>)}
                <Line row={axis} months={months} className="stroke-gold" w={2.5} />
                {sel.points.map((p) => <span key={p.month} title={`${monthName(p.month, 'long')}: ${money(p.price)}`} className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-gold" style={spot(p.month, p.price)} />)}
                {asked.map((p) => <span key={p.number} title={`${tx('E-auction')} ${fmtDay(p.on_day)}: ${money(p.price)}`} className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-ink bg-surface" style={spot(p.on_day.slice(0, 7), p.price)} />)}
              </div>
              <div aria-hidden className="relative mt-1 h-4 text-[11px] text-muted">{months.map((m, i) => <span key={m} className={`absolute -translate-x-1/2 ${i % 2 ? 'max-sm:hidden' : ''}`} style={{ left: `${2 + (i / (months.length - 1)) * 96}%` }}>{monthName(m)}</span>)}</div>
            </div>
            <p className="mt-3 text-[12px] text-muted">{tx('The axis does not start at zero, so small differences can be seen. Dashed line: average before the last purchase.')}</p>
            {asked.length > 0 && <div className="mt-4 border-t border-border pt-3 text-[13px]"><h3 className="flex items-center gap-2 font-semibold"><span aria-hidden className="h-2.5 w-2.5 rotate-45 border-2 border-ink bg-surface" />{tx('Prices from auctions')}</h3>
              <ul className="mt-1 divide-y divide-border">{asked.slice(0, 4).map((p) => <li key={p.number} className="flex items-baseline justify-between gap-3 py-2"><span><Link href={`/app/rfq/${p.rfq_id}?sekme=ihale`} className="hover:underline">{fmtDay(p.on_day)}</Link><span className="block text-[12px] text-muted">{tx('{n} firms', { n: p.firms })}{p.before && p.before > p.price ? ` · ${tx('{p} lower', { p: percent((1 - p.price / p.before) * 100, 1) })}` : ''}</span></span><b className="whitespace-nowrap font-semibold tabular-nums">{money(p.price)}<span className="font-normal text-muted"> / {sel.unit}</span></b></li>)}</ul></div>}
            <Link href={`/app/orders/prices?q=${encodeURIComponent(sel.description)}`} className="btn-ghost mt-3 inline-flex">{tx('See the purchases')}</Link>
          </section>
          {savings.length > 0 && (
            <section className="card ink p-5">
              <p className="text-[13px] text-muted">{tx('Saving against the estimate')} · {tx('last 12 months')}</p>
              <p className="mt-1 text-[28px] font-semibold tracking-[-0.02em]">{shortUsd(saved)} <span className="text-[14px] font-normal text-muted">{percent(estimate ? (saved / estimate) * 100 : null, 1)}</span></p>
              <dl className="mt-3 grid grid-cols-[44px_minmax(0,1fr)_76px] items-center gap-x-3 gap-y-2 text-[13px]">
                {savings.slice(-6).map((s) => { const d = s.est - s.act; return <div key={s.month} className="contents"><dt className="text-muted">{monthName(s.month)}</dt><dd aria-hidden><span className={`block h-2 rounded-sm ${d < 0 ? 'bg-danger' : 'bg-gold'}`} style={{ width: `${(Math.abs(d) / top) * 100}%` }} /></dd><dd className="text-end tabular-nums">{shortUsd(d)}</dd></div>; })}
              </dl>
            </section>)}
        </aside>
      </div>
    </div>
  );
}
