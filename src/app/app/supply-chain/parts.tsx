'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { AnswerSlot } from '@/components/Answers';
import { Empty, Pill } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { byUrgency, shortDay, shortUsd, STATION, STATIONS, addDays, urgency, type ProjectName, type SupplyLine } from '@/lib/supply-chain';
import { tx, uiLocale } from '@/lib/tx';

/** A value kept in the address bar, so a filtered view can be bookmarked and sent to someone. */
export function useUrlState(key: string, init = ''): [string, (v: string) => void] {
  const sp = useSearchParams();
  const [v, setV] = useState(sp.get(key) ?? init);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const set = (next: string) => {
    setV(next);
    // Written after a short pause: Safari refuses more than 100 address changes in 30 seconds, and a slider makes more.
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const u = new URL(window.location.href);
      if (next === init) u.searchParams.delete(key); else u.searchParams.set(key, next);
      window.history.replaceState(null, '', u);
    }, 300);
  };
  return [v, set];
}

export function ProjectSelect({ projects, value, onChange }: { projects: ProjectName[]; value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={tx('Project')} className="input w-auto min-w-[200px] max-w-full">
      <option value="">{tx('All projects')}</option>
      {projects.map((p) => <option key={p.job} value={p.job}>{p.job} · {p.name}</option>)}
    </select>
  );
}

export function DueBadge({ l }: { l: Pick<SupplyLine, 'open' | 'late' | 'risk' | 'due' | 'slack'> }) {
  if (!l.open) return <Pill tone="ok">{tx('in warehouse')}</Pill>;
  if (l.due === null) return <Pill>{tx('no need date')}</Pill>;
  if (l.late) return <Pill tone="danger">{tx('{n} days overdue', { n: -l.due })}</Pill>;
  if (l.risk) return <Pill tone="warn">{tx('{n} days short', { n: -(l.slack ?? 0) })}</Pill>;
  return <Pill tone="ok">{tx('on time')}</Pill>;
}

export type Col<T> = { key: string; head: string; cell: (r: T) => ReactNode; sort?: (r: T) => string | number | null; num?: boolean };

/** Sortable table; a row opens its detail. Shows 60 rows first, the rest on request. */
export function DataTable<T extends { id: string }>({ cols, rows, onOpen, label, empty, maxH = 'max-h-[520px]' }: { cols: Col<T>[]; rows: T[]; onOpen?: (r: T) => void; label: string; empty?: string; maxH?: string }) {
  const [by, setBy] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [all, setAll] = useState(false);
  const loc = uiLocale();
  const sorted = useMemo(() => {
    const f = by && cols.find((c) => c.key === by.key)?.sort;
    if (!f || !by) return rows;
    return [...rows].sort((a, b) => {
      const x = f(a), y = f(b);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // empty values stay at the bottom
      return (typeof x === 'string' ? x.localeCompare(String(y), loc) : x - Number(y)) * by.dir;
    });
  }, [rows, by, cols, loc]);
  if (!rows.length) return <Empty compact title={empty} />;
  const shown = all ? sorted : sorted.slice(0, 60);
  return (
    <div className={`overflow-auto ${maxH}`} tabIndex={0} role="region" aria-label={label}>
      <table className="tbl tbl-sticky min-w-full">
        <thead><tr>{cols.map((c) => {
          const on = by?.key === c.key;
          return (
            <th key={c.key} className={c.num ? 'num !text-end' : ''} aria-sort={on ? (by.dir === 1 ? 'ascending' : 'descending') : undefined}>
              {c.sort ? <button type="button" onClick={() => setBy(on && by.dir === -1 ? null : { key: c.key, dir: on ? -1 : 1 })} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-ink">{c.head}{on && (by.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button> : c.head}
            </th>);
        })}</tr></thead>
        <tbody>{shown.map((r) => (
          <tr key={r.id} onClick={onOpen ? () => onOpen(r) : undefined} className={onOpen ? 'cursor-pointer' : ''}>
            {cols.map((c, i) => <td key={c.key} className={c.num ? 'num text-end tabular-nums' : ''}>{i === 0 && onOpen ? <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(r); }} className="text-start">{c.cell(r)}</button> : c.cell(r)}</td>)}
          </tr>))}</tbody>
      </table>
      {!all && sorted.length > shown.length && <div className="p-3 text-center"><button type="button" onClick={() => setAll(true)} className="btn-ghost">{tx('Show all {n} rows', { n: fmtNum(sorted.length, 0) })}</button></div>}
    </div>
  );
}

export const lineCols = (name: (job: string | null) => string) => ({
  item: { key: 'item', head: tx('Material'), sort: (l) => l.description, cell: (l) => <><span className="block font-medium">{l.description}</span><span className="block whitespace-nowrap text-[12px] text-muted">{l.mr}</span></> },
  project: { key: 'project', head: tx('Project'), sort: (l) => name(l.job), cell: (l) => name(l.job) },
  stage: { key: 'stage', head: tx('Stage'), sort: (l) => STATIONS.indexOf(l.station), cell: (l) => <span className="whitespace-nowrap">{STATION[l.station]}</span> },
  need: { key: 'need', head: tx('Needed on site'), sort: (l) => l.due, cell: (l) => <span className="whitespace-nowrap">{shortDay(l.ros)}</span> },
  state: { key: 'state', head: tx('Status'), sort: (l) => urgency(l), cell: (l) => <DueBadge l={l} /> },
  vendor: { key: 'vendor', head: tx('Vendor'), sort: (l) => l.vendor, cell: (l) => l.vendor ?? '—' },
  buyer: { key: 'buyer', head: tx('Buyer'), sort: (l) => l.buyer, cell: (l) => l.buyer ?? tx('Unassigned') },
  usd: { key: 'usd', head: tx('Amount'), num: true, sort: (l) => l.usd, cell: (l) => shortUsd(l.usd) },
} satisfies Record<string, Col<SupplyLine>>);

/** Panel on the right; closes with Esc, the button or a click outside. */
export function Drawer({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); before?.focus?.(); };
  }, []);
  return (
    <>
      <button type="button" tabIndex={-1} aria-label={tx('Close panel')} onClick={onClose} className="fixed inset-0 z-40 cursor-default bg-black/40" />
      <aside ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="fixed inset-y-0 end-0 z-50 flex w-full flex-col border-s border-border bg-surface shadow-2xl outline-none sm:w-[520px]">
        <header className="flex items-start gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 flex-1"><h2 className="text-[17px] font-semibold leading-tight">{title}</h2>{sub && <p className="mt-1 text-[12px] text-muted">{sub}</p>}</div>
          <button type="button" onClick={onClose} aria-label={tx('Close')} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-ink"><X size={18} /></button>
        </header>
        <AnswerSlot />
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </>
  );
}

export const Facts = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-[150px_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-[13px]">
    {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}
  </dl>
);

/** One line of the chain: where it is, when it is needed, and the records behind it. */
export function LineDrawer({ l, today, project, onClose }: { l: SupplyLine; today: string; project: string; onClose: () => void }) {
  const at = STATIONS.indexOf(l.station);
  return (
    <Drawer title={l.description} sub={`${l.mr} · ${project}`} onClose={onClose}>
      <ol className="mb-5 grid grid-cols-4 gap-x-1.5 gap-y-3 text-[11px]">
        {STATIONS.map((s, i) => (
          <li key={s} aria-current={i === at ? 'step' : undefined} className={i === at ? 'font-semibold' : i < at ? '' : 'text-muted'}>
            <span aria-hidden className={`mb-1 block h-1.5 rounded-full ${i < at ? 'bg-ink' : i === at ? 'bg-gold' : 'track'}`} />{STATION[s]}
          </li>))}
      </ol>
      <Facts rows={[
        [tx('Status'), <DueBadge key="s" l={l} />],
        [tx('Needed on site'), shortDay(l.ros)],
        [tx('Estimated arrival'), l.open ? shortDay(addDays(today, l.left)) : tx('in warehouse')],
        [tx('Qty'), `${fmtNum(l.qty)} ${l.unit}`],
        [tx('Estimated amount'), shortUsd(l.usd)],
        [tx('Buyer'), l.buyer ?? tx('Unassigned')],
        [tx('Vendor'), l.vendor && l.vendor_id ? <Link key="v" href={`/app/vendors/${l.vendor_id}`} className="text-gold hover:underline">{l.vendor}</Link> : l.vendor ?? tx('Not chosen yet')],
        [tx('Order'), l.po && l.po_id ? <Link key="p" href={`/app/orders/${l.po_id}`} className="text-gold hover:underline">{l.po}</Link> : '—'],
        [tx('RFQ'), l.rfq ?? '—'],
        [tx('Shipment'), l.shipment ?? '—'],
      ]} />
      <div className="mt-6 flex flex-wrap gap-2">
        <Link href={`/app/requisitions/${l.mr_id}`} className="btn-gold">{tx('Open requisition')}</Link>
        {l.po_id && <Link href={`/app/orders/${l.po_id}`} className="btn-ghost">{tx('Open order')}</Link>}
      </div>
      {l.open && <p className="mt-5 text-[12px] text-muted">{tx("The arrival is an estimate: it uses this company's average time from request to order and the vendor's own average lead time.")}</p>}
    </Drawer>
  );
}

/** Shared view state of a page that lists lines: names, most urgent first, open detail. */
export function useLines(lines: SupplyLine[], projects: ProjectName[]) {
  const names = useMemo(() => new Map(projects.map((p) => [p.job, p.name])), [projects]);
  const name = (job: string | null) => (job ? names.get(job) ?? job : '—');
  const urgent = useMemo(() => [...lines].sort(byUrgency), [lines]);
  const [open, setOpen] = useState<SupplyLine | null>(null);
  return { name, urgent, open, setOpen };
}

export const NotReady = () => <div className="p-6"><Empty title={tx('These pages are being prepared')} text={tx('The database update for the Supply Chain pages has not been installed yet.')} /></div>;
