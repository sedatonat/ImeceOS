import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Banknote, CalendarClock, DoorOpen, TrendingUp } from 'lucide-react';
import { Empty, Pill, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addDays, dayDiff } from '@/lib/claims';
import { fmtDay, fmtNum } from '@/lib/format';
import { capFor, nextRaise, type Deal } from '@/lib/property';
import { loadDeals, loadMoney, loadNames, loadRates, loadSettings } from '@/lib/property-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import DealPanel from '../DealPanel';
import { BuildingPick, NoSight, short, sums } from '../parts';

type SP = { b?: string; t?: string; id?: string; do?: string };

/** Who rents what, when the rent may go up and by how much, and which lease ends soon. */
export default async function Rents(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const rights = await loadRights(supabase, 'property');
  if (!rights.has('property.deals.view')) return <div><PageTitle title={tx('Leases')} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const today = todayIst(), [deals, money, names, set, rates] = await Promise.all([loadDeals(supabase, 'lease'), loadMoney(supabase), loadNames(supabase), loadSettings(supabase), loadRates(supabase)]);
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ b: sp.b, t: sp.t, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/property/rents${x.size ? `?${x}` : ''}`; };
  const all = deals.filter((d) => !sp.b || names.unit(d.unit_id)?.building_id === sp.b), live = all.filter((d) => d.status === 'active'), add = (l: Deal[], f = (d: Deal) => d.amount) => sums(l.map((d) => [d.currency, f(d)])), late = (d: Deal) => (money.get(d.id)?.late ?? 0) > 0.5;
  const raiseIn = (d: Deal) => { const r = nextRaise(d); return r && !d.leave_on ? dayDiff(today, r) : null; }, endIn = (d: Deal) => dayDiff(today, d.leave_on ?? d.end_on!), country = (d: Deal) => names.building(d.unit_id)?.country ?? 'TR';
  const lists: Record<string, Deal[]> = { all: live, raise: live.filter((d) => { const n = raiseIn(d); return n !== null && n <= 60; }), end: live.filter((d) => endIn(d) <= 90), late: live.filter(late), past: all.filter((d) => d.status !== 'active') };
  const tab = sp.t && lists[sp.t] ? sp.t : 'all', when = (d: Deal) => Math.min(late(d) ? -1000 : 9999, raiseIn(d) ?? 9999, endIn(d)), shown = [...lists[tab]].sort((a, b) => (tab === 'past' ? b.closed_on!.localeCompare(a.closed_on!) : when(a) - when(b)));
  const forRent = names.units.filter((u) => u.offer === 'rent' && u.side === 'ours' && (!sp.b || u.building_id === sp.b)), area = (l: { gross_m2: number | null }[]) => l.reduce((a, u) => a + Number(u.gross_m2 ?? 0), 0), taken = new Set(live.map((d) => d.unit_id)), full = area(forRent.filter((u) => taken.has(u.id))), whole = area(forRent);
  const keep = lists.past.filter((d) => d.refund && !d.refunded_on), chosen = deals.find((d) => d.id === sp.id) ?? null;
  // What the raises of the next sixty days bring in a month, at the legal limit.
  const more = (d: Deal) => (d.amount * (d.raise_by === 'fixed' ? Number(d.raise_pct ?? 0) : capFor(rates, country(d), addDays(today, raiseIn(d)!))?.pct ?? 0)) / 100;
  if (sp.id && !chosen) { const { data } = await supabase.from('re_deals').select('kind').eq('id', sp.id).maybeSingle(); if (data?.kind === 'sale') redirect(`/app/property/sales?id=${sp.id}`); }
  return (
    <div>
      <PageTitle title={tx('Leases')} sub={tx('Who rents what, when the rent may go up, and which lease ends soon')}><BuildingPick buildings={names.buildings} cur={sp.b} keep={{ t: sp.t }} /><Link href={`/app/property?show=for_rent${sp.b ? `&b=${sp.b}` : ''}`} className="btn-ghost">{tx('Unit board')}</Link></PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Rent a month')} value={add(live)} icon={Banknote} sub={tx('{n} leases, without VAT', { n: live.length })} />
          <Stat label={tx('Rented by area')} value={whole ? tx('{n}%', { n: Math.round((full / whole) * 100) }) : '—'} icon={DoorOpen} bar={{ v: full, max: whole }} sub={whole > full ? tx('{n} m² are empty', { n: fmtNum(whole - full, 0) }) : tx('nothing is empty')} />
          <Stat label={tx('Raises in the next 60 days')} value={lists.raise.length} icon={TrendingUp} tone={lists.raise.length ? 'gold' : undefined} sub={lists.raise.length ? tx('up to {a} more a month', { a: add(lists.raise, more) }) : tx('none')} href={url({ t: 'raise', id: undefined })} />
          <Stat label={tx('Ending within 90 days')} value={lists.end.length} icon={CalendarClock} tone={lists.end.length ? 'warn' : 'ok'} sub={lists.end.length ? tx('{a} a month', { a: add(lists.end) }) : tx('none')} href={url({ t: 'end', id: undefined })} />
        </StatGrid>
        {keep.length > 0 && <p className="card px-4 py-3 text-[13px]">{tx('Deposits to give back:')} {keep.map((d, i) => <span key={d.id}>{i > 0 && ', '}<Link href={url({ t: 'past', id: d.id })} scroll={false} className="text-gold hover:underline">{d.person} · {short(d.refund, d.currency)}</Link> <span className={d.refund_by && d.refund_by < today ? 'text-danger' : 'text-muted'}>({fmtDay(d.refund_by)})</span></span>)}</p>}
        <div className="card overflow-hidden">
          <div className="px-4 pt-3"><StatusTabs cur={tab} href={(t) => url({ t: t === 'all' ? undefined : t, id: undefined })} tabs={[{ k: 'all', l: tx('All leases'), n: live.length }, { k: 'raise', l: tx('Raise is near'), n: lists.raise.length }, { k: 'end', l: tx('Ends soon'), n: lists.end.length }, { k: 'late', l: tx('Late'), n: lists.late.length }, { k: 'past', l: tx('Ended'), n: lists.past.length }]} /></div>
          {shown.length ? <ul className="divide-y divide-border/60">{shown.map((d) => { const r = nextRaise(d), n = raiseIn(d), c = r ? capFor(rates, country(d), r) : null, e = d.leave_on ?? d.end_on; return (
            <li key={d.id}><Link href={url({ id: d.id })} scroll={false} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px] hover:bg-gold/5 lg:grid-cols-[minmax(0,1.2fr)_140px_210px_200px_170px] ${chosen?.id === d.id ? 'bg-gold/10' : ''}`}>
              <span className="min-w-0"><span className="block truncate text-[14px] font-medium">{d.person}</span><span className="block truncate text-[12px] text-muted">{d.number} · {names.name(d.unit_id)}</span></span>
              <span className="text-end tabular-nums">{fmtNum(d.amount, 0)} {d.currency}</span>
              {d.status === 'active' ? <>
                <span className={`col-span-2 text-[12px] lg:col-span-1 ${n !== null && n <= 60 ? 'text-ink' : 'text-muted'}`}>{r && !d.leave_on ? <>{n! < 0 ? tx('Could go up since {d}', { d: fmtDay(r) }) : tx('Goes up on {d}', { d: fmtDay(r) })}{d.raise_by === 'fixed' ? ` · ${tx('{n}%', { n: fmtNum(d.raise_pct ?? 0, 0) })}` : c && ` · ${tx('up to {n}%', { n: fmtNum(c.pct, 2) })}`}</> : d.leave_on ? '' : tx('agreed without a raise')}</span>
                <span className={`col-span-2 text-[12px] lg:col-span-1 ${endIn(d) <= 90 ? 'text-warn' : 'text-muted'}`}>{d.leave_on ? tx('The tenant leaves on {d}.', { d: fmtDay(e) }) : endIn(d) < 0 ? tx('Ran out on {d}, goes on', { d: fmtDay(e) }) : tx('Runs until {d}', { d: fmtDay(e) })}</span>
                <span className="col-span-2 text-[12px] lg:col-span-1">{late(d) ? <Pill tone="danger">{tx('{a} late', { a: short(money.get(d.id)!.late, '') })}</Pill> : <Pill tone="ok">{tx('Paid up')}</Pill>}</span></>
                : <><span className="col-span-2 text-[12px] text-muted">{tx('Ended on {d}: {t}', { d: fmtDay(d.closed_on), t: d.close_reason ?? '' })}</span><span className="col-span-2 text-[12px] lg:col-span-1">{d.refund ? <Pill tone={d.refunded_on ? 'muted' : 'warn'}>{d.refunded_on ? tx('Deposit given back') : tx('Deposit not given back')}</Pill> : null}</span></>}</Link></li>); })}</ul>
            : <Empty compact title={tx('No lease here')} text={tab === 'all' ? tx('A unit is rented out from the unit board.') : tx('Nothing to do in this list.')} />}
        </div>
      </div>
      {chosen && <DealPanel s={supabase} d={chosen} m={money.get(chosen.id)} unit={names.unit(chosen.unit_id)} building={names.building(chosen.unit_id)} name={names.name(chosen.unit_id)} finish={null} set={set} rights={rights} today={today} doing={sp.do} close={url({})} at={(k) => url({ id: chosen.id, do: k })} />}
    </div>);
}
