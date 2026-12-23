'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AbcBadge } from '@/components/AbcBadge';
import { Pill } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { shortDay, shortUsd } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { ZONE, type Stock, type Warehouse, type Zone } from '@/lib/wms-pages';
import { Drawer, Facts, type Col } from '../supply-chain/parts';

export const ZONE_DOT: Record<Zone, string> = { short: 'bg-danger', healthy: 'bg-ok', excess: 'bg-gold', idle: 'bg-muted' };
export const amount = (qty: number, unit: string) => `${fmtNum(qty, qty % 1 ? 1 : 0)} ${unit}`;
const perDay = (n: number) => (!n ? '—' : n < 0.05 ? `< ${fmtNum(0.1, 1)}` : fmtNum(n, 1));
export const shelfList = (s: Pick<Stock, 'shelves'>) => s.shelves.map((x) => x.code ?? tx('no shelf')).join(', ') || '—';

export function WarehouseSelect({ warehouses, value, onChange, all }: { warehouses: Warehouse[]; value: string; onChange: (v: string) => void; all?: boolean }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={tx('Warehouse')} className="input w-auto min-w-[200px] max-w-full">
      {all && <option value="">{tx('All warehouses')}</option>}
      {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
    </select>
  );
}

export function Choice<T extends string>({ options, value, onChange, label }: { options: [T, string][]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={value === k ? 'btn-gold' : 'btn-ghost'}>{l}</button>)}
    </div>
  );
}

export function Cover({ s }: { s: Pick<Stock, 'cover' | 'zone'> }) {
  if (s.cover === null) return <span className="whitespace-nowrap text-muted">{tx('no issue')}</span>;
  const text = tx('{n} days', { n: fmtNum(Math.round(s.cover), 0) });
  return s.zone === 'short' ? <Pill tone="danger">{text}</Pill> : <span className="whitespace-nowrap">{text}</span>;
}

export const stockCols = (name: (wh: string) => string) => ({
  item: { key: 'item', head: tx('Material'), sort: (s) => s.item.description, cell: (s) => <span className="font-medium">{s.item.description}</span> },
  wh: { key: 'wh', head: tx('Warehouse'), sort: (s) => name(s.wh), cell: (s) => name(s.wh) },
  abc: { key: 'abc', head: tx('Class'), sort: (s) => s.item.abc, cell: (s) => <AbcBadge cls={s.item.abc} /> },
  qty: { key: 'qty', head: tx('On hand'), num: true, sort: (s) => s.qty, cell: (s) => <span className="whitespace-nowrap">{amount(s.qty, s.item.unit)}</span> },
  daily: { key: 'daily', head: tx('Used per day'), num: true, sort: (s) => s.daily, cell: (s) => perDay(s.daily) },
  cover: { key: 'cover', head: tx('Lasts'), num: true, sort: (s) => s.cover, cell: (s) => <Cover s={s} /> },
  issued: { key: 'issued', head: tx('Last issue'), sort: (s) => s.issued, cell: (s) => <span className="whitespace-nowrap">{s.issued ? shortDay(s.issued) : tx('never')}</span> },
  usd: { key: 'usd', head: tx('Value'), num: true, sort: (s) => s.usd, cell: (s) => shortUsd(s.usd) },
} satisfies Record<string, Col<Stock>>);

/** One material in one warehouse: how much, for how long, on which shelves. */
export function StockDrawer({ s, warehouse, onClose }: { s: Stock; warehouse: string; onClose: () => void }) {
  const rows: [string, ReactNode][] = [
    [tx('Status'), <span key="z" className="inline-flex items-center gap-2"><i aria-hidden className={`h-2.5 w-2.5 rounded-full ${ZONE_DOT[s.zone]}`} />{ZONE[s.zone]}</span>],
    [tx('On hand'), amount(s.qty, s.item.unit)],
    ...(s.held > 0 ? [[tx('Held by quality control'), <Link key="q" href="/app/warehouse/qc-hold" className="text-gold hover:underline">{amount(s.held, s.item.unit)}</Link>] as [string, ReactNode]] : []),
    [tx('Lasts'), <Cover key="c" s={s} />],
    [tx('Used per day'), s.daily ? `${perDay(s.daily)} ${s.item.unit}` : '—'],
    [tx('Purchase time'), tx('{n} days', { n: s.lead })],
    [tx('Last issue'), s.issued ? shortDay(s.issued) : tx('never')],
    [tx('Last counted'), s.counted ? shortDay(s.counted) : tx('never')],
    [tx('ABC class'), s.item.abc],
    [tx('Value'), shortUsd(s.usd)],
  ];
  return (
    <Drawer title={s.item.description} sub={warehouse} onClose={onClose}>
      <Facts rows={rows} />
      <h3 className="mb-2 mt-6 text-[14px] font-semibold">{tx('Shelves')}</h3>
      <ul className="divide-y divide-border text-[13px]">{s.shelves.map((x) => <li key={x.code ?? ''} className="flex justify-between py-2"><span>{x.code ?? tx('no shelf')}</span><span className="tabular-nums">{amount(x.qty, s.item.unit)}</span></li>)}</ul>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link href={`/app/wms/find?item=${encodeURIComponent(s.item.key)}`} className="btn-gold">{tx('See this material everywhere')}</Link>
        <Link href={newRequest(s.item)} className="btn-ghost">{tx('Open a requisition')}</Link>
      </div>
      <p className="mt-5 text-[12px] text-muted">{tx('How long it lasts is worked out from the issues of the last 90 days, without what quality control holds.')}</p>
    </Drawer>
  );
}
export const newRequest = (i: { description: string; unit: string }) => `/app/requisitions/new?${new URLSearchParams({ item: i.description, unit: i.unit })}`;
