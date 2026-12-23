'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Pill } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { DOCS, etaPassed, hasDoc, margin, needs, type Doc, type Trip } from '@/lib/logistics-pages';
import { shortDay } from '@/lib/supply-chain';
import { L, tx, uiLocale } from '@/lib/tx';
import { Drawer, Facts, type Col } from '../supply-chain/parts';
import { LTL, STL } from '../tracking/calc';

export const DOC: Record<Doc, string> = L({ 'CMR / e-CMR': 'CMR', 'Ticari fatura': 'Commercial invoice', 'Paket listesi': 'Packing list', 'Taşıma PO (call-off)': 'Transport order', 'T1 transit beyannamesi': 'T1 transit', 'Gabari izin belgesi': 'Oversize permit', 'Güzergâh etüdü': 'Route survey', 'Kaldırma planı': 'Lifting plan' });
export const euro = (n: number, d = 0) => `€${n.toLocaleString(uiLocale(), { maximumFractionDigits: d, minimumFractionDigits: d })}`;
export const tons = (kg: number) => tx('{n} t', { n: fmtNum(Math.round(kg / 100) / 10) });
export const statusOf = (t: Trip) => STL[t.status] ?? t.status;

export function MarginPill({ t, today }: { t: Trip; today: string }) {
  const m = margin(t, today);
  if (m === null) return <Pill>{tx('no need date')}</Pill>;
  return m < 0 ? <Pill tone="danger">{tx('{n} days too late', { n: -m })}</Pill> : <Pill tone={m <= 1 ? 'warn' : 'ok'}>{tx('{n} days spare', { n: m })}</Pill>;
}
export const etaText = (t: Trip, today: string) => (t.status === 'ARRIVED' ? tx('at site') : etaPassed(t, today) ? tx('date passed') : shortDay(t.eta));

export const tripCols = (today: string) => ({
  trip: { key: 'trip', head: tx('Trip'), sort: (t) => t.origin, cell: (t) => <><span className="block whitespace-nowrap font-medium">{t.origin} → {t.destination}</span><span className="block whitespace-nowrap text-[12px] text-muted">{t.code}</span></> },
  status: { key: 'status', head: tx('Status'), sort: (t) => statusOf(t), cell: (t) => <span className="whitespace-nowrap">{statusOf(t)}</span> },
  place: { key: 'place', head: tx('Last position'), sort: (t) => t.place, cell: (t) => t.place || '—' },
  eta: { key: 'eta', head: tx('Estimated arrival'), sort: (t) => t.eta, cell: (t) => <span className="whitespace-nowrap">{etaText(t, today)}</span> },
  ros: { key: 'ros', head: tx('Needed on site'), sort: (t) => t.ros, cell: (t) => <span className="whitespace-nowrap">{shortDay(t.ros)}</span> },
  margin: { key: 'margin', head: tx('Days to spare'), sort: (t) => margin(t, today), cell: (t) => <MarginPill t={t} today={today} /> },
  cargo: { key: 'cargo', head: tx('Cargo'), sort: (t) => t.cargo, cell: (t) => <span className="block max-w-[240px] truncate" title={t.cargo}>{t.cargo || '—'}</span> },
  kg: { key: 'kg', head: tx('Weight'), num: true, sort: (t) => t.kg, cell: (t) => tons(t.kg) },
} satisfies Record<string, Col<Trip & { id: string }>>);

/** Everything about one trip: dates, load, documents. */
export function TripDrawer({ t, today, project, onClose, children }: { t: Trip; today: string; project: string; onClose: () => void; children?: ReactNode }) {
  const list = t.docs !== null || t.crosses ? DOCS.filter((d) => needs(t, d) || hasDoc(t, d)) : [];
  return (
    <Drawer title={`${t.origin} → ${t.destination}`} sub={`${t.code} · ${project}`} onClose={onClose}>
      <Facts rows={[
        [tx('Status'), statusOf(t)],
        [tx('Last position'), `${t.place || '—'}${t.lastPing ? `, ${shortDay(t.lastPing)}` : ''}`],
        [tx('Distance'), tx('{a} of {b} km', { a: fmtNum(t.done), b: fmtNum(t.km) })],
        [tx('Estimated arrival'), t.status === 'ARRIVED' ? tx('at site') : etaPassed(t, today) ? <Pill key="p" tone="warn">{tx('The estimated date has passed; no new date given')}</Pill> : shortDay(t.eta)],
        [tx('Contract date'), shortDay(t.contractEta)],
        [tx('Needed on site'), shortDay(t.ros)],
        [tx('Days to spare'), <MarginPill key="m" t={t} today={today} />],
        ...(t.slot ? [[tx('Agreed unloading day'), shortDay(t.slot)] as [string, string]] : []),
        [tx('Cargo'), t.cargo || '—'],
        [tx('Weight'), `${tons(t.kg)}${LTL[t.load] ? `, ${LTL[t.load]}` : ''}`],
        [tx('Carrier'), t.carrier ?? '—'],
        [tx('Freight'), t.freight ? `${euro(t.freight)}${t.km ? ` (${tx('{n} per km', { n: euro(t.freight / t.km, 2) })})` : ''}` : '—'],
      ]} />
      {children}
      {list.length > 0 && <>
        <h3 className="mb-2 mt-6 text-[14px] font-semibold">{tx('Documents')}</h3>
        <ul className="divide-y divide-border text-[13px]">{list.map((d) => <li key={d} className="flex items-center justify-between py-2"><span>{DOC[d]}</span>{hasDoc(t, d) ? <Pill tone="ok">{tx('ready')}</Pill> : <Pill tone="danger">{tx('missing')}</Pill>}</li>)}</ul>
      </>}
      <div className="mt-6 flex flex-wrap gap-2"><Link href={`/app/tracking/history?t=${encodeURIComponent(t.code)}`} className="btn-gold">{tx('Location history')}</Link><Link href="/app/tracking" className="btn-ghost">{tx('Open vehicle tracking')}</Link></div>
    </Drawer>
  );
}
