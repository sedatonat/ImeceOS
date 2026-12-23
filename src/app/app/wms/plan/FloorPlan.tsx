'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Empty } from '@/components/ui';
import { percent, shortUsd, total } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { bays, matches, type Bay, type PlanMode, type Stock, type Warehouse } from '@/lib/wms-pages';
import { PageTitle } from '../../supply-chain/PageTitle';
import { DataTable, useUrlState, type Col } from '../../supply-chain/parts';
import { amount, Choice, Cover, shelfList, StockDrawer, WarehouseSelect } from '../parts';

type Row = Bay['rows'][number] & { id: string };
const PER_ROW = 3;

/** The warehouse from above: shelves coloured by value, idle stock or shortage; a search lights up the shelf. */
export default function FloorPlan({ stock, warehouses }: { stock: Stock[]; warehouses: Warehouse[] }) {
  const [at, setAt] = useUrlState('warehouse');
  const [mode, setMode] = useUrlState('show', 'value');
  const [q, setQ] = useUrlState('q');
  const [shelf, setShelf] = useState<string | null | undefined>();
  const [open, setOpen] = useState<Stock | null>(null);
  const w = warehouses.find((x) => x.id === at) ?? warehouses[0], m: PlanMode = mode === 'idle' || mode === 'short' ? mode : 'value';
  if (!w) return <div><PageTitle title={tx('Warehouse plan')} /><div className="p-6"><Empty title={tx('Nothing is in stock yet')} /></div></div>;

  const own = stock.filter((s) => s.wh === w.id), all = bays(own, w.shelves, m), top = Math.max(...all.map((b) => b.metric), 0.0001);
  const hits = q.trim() ? own.filter((s) => matches(s.item.description, q)) : [], hot = new Set(hits.flatMap((s) => s.shelves.map((x) => x.code)));
  const sel = all.find((b) => b.code === shelf) ?? all.find((b) => hot.has(b.code)) ?? all.reduce((a, b) => (b.metric > a.metric ? b : a), all[0]);
  const held = own.filter((s) => s.held > 0).length, seesPrice = own.some((s) => s.usd !== null);
  const text = (b: Bay) => (m === 'value' ? shortUsd(seesPrice ? b.usd : null) : m === 'idle' ? percent(b.metric) : tx('{n} materials', { n: b.metric }));
  const rows: Bay[][] = []; for (let i = 0; i < all.length; i += PER_ROW) rows.push(all.slice(i, i + PER_ROW));
  const inside: Row[] = (sel?.rows ?? []).map((r) => ({ ...r, id: r.s.id })).sort((a, b) => +hits.includes(b.s) - +hits.includes(a.s));
  const cols: Col<Row>[] = [
    { key: 'item', head: tx('Material'), sort: (r) => r.s.item.description, cell: (r) => <span className={hits.includes(r.s) ? 'font-semibold text-gold' : 'font-medium'}>{r.s.item.description}</span> },
    { key: 'qty', head: tx('On this shelf'), num: true, sort: (r) => r.qty, cell: (r) => <span className="whitespace-nowrap">{amount(r.qty, r.s.item.unit)}</span> },
    { key: 'cover', head: tx('Lasts'), num: true, sort: (r) => r.s.cover, cell: (r) => <Cover s={r.s} /> },
  ];
  return (
    <div>
      <PageTitle title={tx('Warehouse plan')} sub={`${w.name}: ${tx('{n} materials', { n: own.length })}, ${shortUsd(seesPrice ? total(own, (s) => s.usd) : null)}`}>
        <WarehouseSelect warehouses={warehouses} value={w.id} onChange={(v) => { setAt(v); setShelf(undefined); }} />
      </PageTitle>
      <div className="grid grid-cols-1 items-start gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
            <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setShelf(undefined); }} placeholder={tx('Search a material, see its shelf')} aria-label={tx('Search a material, see its shelf')} className="input min-w-[200px] flex-1" />
            <Choice label={tx('Colour the shelves by')} value={m} onChange={setMode} options={[['value', tx('Value')], ['idle', tx('Not moving')], ['short', tx('Running out')]]} />
          </div>
          <div className="p-4 sm:p-6">
            <div className="rounded-xl border-4 border-muted/50 bg-surface-2 p-2 sm:p-6">
              {rows.map((row, i) => (
                <div key={i}>
                  {i > 0 && <p aria-hidden className="track my-4 rounded-full px-4 py-1 text-[12px] text-muted">{i === 1 ? tx('Main corridor') : '\u00a0'}</p>}
                  <ul className="grid grid-cols-3 gap-2 sm:gap-6">{row.map((b) => (
                    <li key={b.code ?? ''}><button type="button" aria-pressed={b === sel} onClick={() => setShelf(b.code)} className={`card block w-full p-2 text-start transition-shadow sm:p-3 ${b === sel ? 'outline outline-[3px] outline-ink' : hot.has(b.code) ? 'outline outline-[3px] outline-gold' : ''}`}>
                      <span className="flex flex-wrap items-baseline justify-between gap-x-2"><b className="text-[15px] font-semibold">{b.code ?? tx('no shelf')}</b><span className="text-[13px] tabular-nums">{text(b)}</span></span>
                      <span aria-hidden className="mt-2 grid grid-cols-4 gap-0.5 sm:gap-1">{Array.from({ length: 8 }, (_, j) => <i key={j} className="h-6 rounded border-t-4 border-ink/10 sm:h-9" style={{ background: `color-mix(in srgb, rgb(var(--c-gold)) ${Math.round((b.metric / top) ** 2 * 88)}%, rgb(var(--c-surface-2)))` }} />)}</span>
                      <span className="mt-2 block text-[12px] text-muted">{tx('{n} materials', { n: b.rows.length })}</span>
                    </button></li>))}</ul>
                </div>))}
              <p className="mt-5 text-center text-[12px] text-muted"><span aria-hidden className="mx-auto mb-1 block h-2 w-28 rounded-full bg-surface" />{tx('Entrance')}</p>
            </div>
            <p className="mt-4 text-[13px]" role="status">
              {q.trim() ? (hits.length ? <>{tx('{n} materials found', { n: hits.length })}: {hits.slice(0, 3).map((s) => `${s.item.description} (${shelfList(s)})`).join(', ')}.</> : `${tx('Not in this warehouse')}.`)
                : <span className="text-muted">{m === 'value' ? tx('Dark orange: the most valuable shelf.') : m === 'idle' ? tx('Dark orange: a large share of the shelf was not used in the last 90 days.') : tx('Dark orange: the most materials running out.')}</span>}
              {held > 0 && <> <Link href="/app/warehouse/qc-hold" className="text-gold hover:underline">{tx('{n} materials are waiting in quality control.', { n: held })}</Link></>}
            </p>
          </div>
        </section>
        <section className="card overflow-hidden">
          <div className="flex items-baseline justify-between gap-3 border-b border-border p-4"><h2 className="text-[16px] font-semibold">{sel?.code ? tx('Shelf {s}', { s: sel.code }) : tx('Without a shelf')}</h2><span className="text-[12px] text-muted">{tx('{n} materials', { n: inside.length })}, {shortUsd(seesPrice ? sel?.usd : null)}</span></div>
          <DataTable cols={cols} rows={inside} onOpen={(r) => setOpen(r.s)} label={tx('Contents of the shelf')} empty={tx('This shelf is empty')} maxH="max-h-[640px]" />
        </section>
      </div>
      {open && <StockDrawer s={open} warehouse={w.name} onClose={() => setOpen(null)} />}
    </div>
  );
}
