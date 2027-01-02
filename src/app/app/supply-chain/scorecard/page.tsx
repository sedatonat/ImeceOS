import { requireActive } from '@/lib/session';
import { limitsOf, monthName, percent, shortUsd, total, type Direction, type Limits } from '@/lib/supply-chain';
import { loadOpenTrips, loadOverview } from '@/lib/supply-chain-server';
import { auctionHref, gainOf } from '@/lib/auction-links';
import { loadAuctions, loadAuctionShare } from '@/lib/auction-links-server';
import { fmtNum } from '@/lib/format';
import { tx } from '@/lib/tx';
import { NotReady } from '../parts';
import Scorecard, { type Metric, type Worst } from './Scorecard';

type Vendor = { id: string; name: string; n: number; otif: number; lead: number | null };
type Figures = {
  months: { month: string; n: number; otif: number; lead: number | null }[]; late_vendors: Vendor[]; slow_vendors: Vendor[];
  savings: { month: string; est: number; act: number }[]; gate: { n: number; over: number }; gate_worst: { id: string; number: string; warehouse_id: string; wait: number; free: number }[];
  a_stock: { n: number; short: number }; a_worst: { warehouse_id: string; description: string; cover: number; lead: number }[];
  idle: { usd: number | null; total: number | null }; idle_worst: { warehouse_id: string; description: string; usd: number; last: string | null }[];
  counts: { warehouse_id: string; days: number | null; n: number; never: number }[];
};
const share = (part: number, all: number) => (all ? (part / all) * 100 : null);

/** Where do we stand against target: eleven measures of Procurement, Logistics and WMS, and what pulls each one down. */
export default async function SupplyScorecard() {
  const { supabase } = await requireActive();
  const [d, buying, stock, { data: rows }, { data: wh }, { data: org }, auctions, given] = await Promise.all([
    loadOverview(), supabase.rpc('supply_score_buying'), supabase.rpc('supply_score_stock'), supabase.from('kpi_targets').select('code, target, amber_band, direction'), supabase.from('warehouses').select('id, name'), supabase.rpc('current_org'), loadAuctions(supabase), loadAuctionShare(supabase),
  ]);
  const error = buying.error ?? stock.error;
  if (!d.ready || (error && ['PGRST202', '42883'].includes(error.code))) return <NotReady />;
  if (error) throw new Error(error.message);
  const f = { ...buying.data, ...stock.data } as Figures;
  const [{ trips }, { data: may }] = await Promise.all([loadOpenTrips(supabase, d.today), supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.kpi_targets.manage' })]);

  const store = (id: string) => wh?.find((w) => w.id === id)?.name ?? '—', project = (job: string | null) => d.projects.find((p) => p.job === job)?.name ?? job ?? '—';
  const days = (n: number | null) => (n === null ? '—' : tx('{n} days', { n: fmtNum(n, 0) }));
  const limits = (code: string, dir: Direction, def: Limits) => limitsOf(rows?.find((r) => r.code === code), dir, def);
  const last = f.months.at(-1), full = f.months.filter((m) => m.month < d.today.slice(0, 7)).at(-1);
  const open = d.cells.filter((c) => c.station !== 'received'), nOpen = total(open, (c) => c.n), nRisk = total(open, (c) => c.risk);
  const dated = trips.filter((t) => t.margin !== null), missed = dated.filter((t) => t.margin! < 0).sort((a, b) => a.margin! - b.margin!);
  const est = total(f.savings, (s) => s.est), counted = f.counts.filter((c) => c.days !== null);
  const brought = gainOf(auctions), cut = (a: (typeof auctions)[number]) => (1 - a.last_price! / a.first_price!) * 100;
  const vendor = (v: Vendor, value: string): Worst => ({ label: v.name, value, href: `/app/vendors/${v.id}` });

  const metrics: Metric[] = [
    { code: 'OTIF', group: 'Procurement', name: tx('Delivered in full and on time'), period: last ? tx('{m}, {n} deliveries', { m: monthName(last.month, 'long'), n: last.n }) : '', value: last?.otif ?? null, unit: '%', dir: 'higher', scale: 100, ...limits('OTIF', 'higher', { target: 95, alarm: 90 }), worst: f.late_vendors.map((v) => vendor(v, percent(v.otif))) },
    { code: 'SC_LEAD', group: 'Procurement', name: tx('Vendor lead time'), period: full ? tx('average of {m}', { m: monthName(full.month, 'long') }) : '', value: full?.lead ?? null, unit: 'd', dir: 'lower', scale: 70, ...limits('SC_LEAD', 'lower', { target: 35, alarm: 45 }), worst: f.slow_vendors.map((v) => vendor(v, days(v.lead))) },
    { code: 'SC_SAVING', group: 'Procurement', name: tx('Saving against the estimate'), period: tx('last 12 months'), value: est ? (1 - total(f.savings, (s) => s.act) / est) * 100 : null, unit: '%', dir: 'higher', scale: 6, ...limits('SC_SAVING', 'higher', { target: 3, alarm: 1 }), worst: [...f.savings].sort((a, b) => (a.est - a.act) / a.est - (b.est - b.act) / b.est).slice(0, 8).map((s) => ({ label: `${monthName(s.month, 'long')} ${s.month.slice(0, 4)}`, value: `${shortUsd(s.est - s.act)} · ${percent((1 - s.act / s.est) * 100, 1)}` })) },
    { code: 'SC_RISK', group: 'Procurement', name: tx('Share of lines that will not make it'), period: tx('open lines'), value: share(nRisk, nOpen), unit: '%', dir: 'lower', scale: 60, ...limits('SC_RISK', 'lower', { target: 10, alarm: 25 }), worst: d.worst.map((l) => ({ label: `${l.description}, ${project(l.job)}`, value: tx('{n} days short', { n: -l.slack! }), href: `/app/requisitions/${l.mr_id}` })) },
    { code: 'SC_AUCTION', group: 'Procurement', name: tx('Share of the orders given by auction'), period: tx('last 12 months, by amount'), value: given?.usd ? share(given.auction_usd ?? 0, given.usd) : null, unit: '%', dir: 'higher', scale: 60, ...limits('SC_AUCTION', 'higher', { target: 20, alarm: 5 }), worst: (given?.large ?? []).map((o) => ({ label: `${o.number}, ${o.title}`, value: shortUsd(o.usd), href: `/app/orders/${o.id}` })) },
    { code: 'SC_AUCTION_GAIN', group: 'Procurement', name: tx('Gain in the auctions'), period: tx('{n} auctions, last 12 months', { n: brought.n }), value: brought.pct, unit: '%', dir: 'higher', scale: 20, ...limits('SC_AUCTION_GAIN', 'higher', { target: 5, alarm: 2 }), worst: auctions.filter((a) => a.phase === 'ended' && a.decided && !a.given_up && a.first_price && a.last_price != null).sort((a, b) => cut(a) - cut(b)).slice(0, 8).map((a) => ({ label: `${a.number}, ${a.title}`, value: percent(cut(a), 1), href: auctionHref(a) })) },
    { code: 'SC_TRIPS', group: 'Logistics', name: tx('Trips that meet the need date'), period: tx('open trips'), value: share(dated.length - missed.length, dated.length), unit: '%', dir: 'higher', scale: 100, ...limits('SC_TRIPS', 'higher', { target: 95, alarm: 85 }), worst: missed.slice(0, 8).map((t) => ({ label: `${t.origin} → ${t.destination}`, value: tx('{n} days too late', { n: -t.margin! }), href: '/app/supply-chain/map' })) },
    { code: 'SC_GATE', group: 'Logistics', name: tx('Vehicles over the free waiting time at the gate'), period: tx('last 90 days, {n} vehicles', { n: f.gate.n }), value: share(f.gate.over, f.gate.n), unit: '%', dir: 'lower', scale: 60, ...limits('SC_GATE', 'lower', { target: 10, alarm: 25 }), worst: f.gate_worst.map((g) => ({ label: `${g.number}, ${store(g.warehouse_id)}`, value: tx('{n} min', { n: g.wait }), href: `/app/warehouse/${g.id}` })) },
    { code: 'SC_ASTOCK', group: 'WMS', name: tx('Class A items with enough stock'), period: tx('covers the vendor lead time'), value: share(f.a_stock.n - f.a_stock.short, f.a_stock.n), unit: '%', dir: 'higher', scale: 100, ...limits('SC_ASTOCK', 'higher', { target: 97, alarm: 94 }), worst: f.a_worst.map((a) => ({ label: `${a.description}, ${store(a.warehouse_id)}`, value: tx('{n} of {m} days', { n: a.cover, m: a.lead }), href: '/app/warehouse/minimum' })) },
    { code: 'SC_IDLE', group: 'WMS', name: tx('Share of idle stock'), period: tx('no issue for 13 weeks'), value: f.idle.total ? share(f.idle.usd ?? 0, f.idle.total) : null, unit: '%', dir: 'lower', scale: 60, ...limits('SC_IDLE', 'lower', { target: 5, alarm: 15 }), worst: f.idle_worst.map((i) => ({ label: `${i.description}, ${store(i.warehouse_id)}`, value: shortUsd(i.usd) })) },
    { code: 'SC_COUNT', group: 'WMS', name: tx('Days since class A items were counted'), period: tx('average of all warehouses'), value: counted.length ? total(counted, (c) => c.days! * (c.n - c.never)) / Math.max(1, total(counted, (c) => c.n - c.never)) : null, unit: 'd', dir: 'lower', scale: 130, ...limits('SC_COUNT', 'lower', { target: 30, alarm: 60 }), worst: f.counts.slice(0, 8).map((c) => ({ label: store(c.warehouse_id), value: `${days(c.days)}${c.never ? ` · ${tx('{n} never counted', { n: c.never })}` : ''}`, href: '/app/warehouse/sayim' })) },
  ];
  return <Scorecard metrics={metrics} months={f.months} month={d.today.slice(0, 7)} canEdit={!!may} />;
}
