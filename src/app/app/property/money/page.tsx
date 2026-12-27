import Link from 'next/link';
import { Banknote, CalendarClock, CalendarDays, HandCoins } from 'lucide-react';
import CopyText from '@/components/CopyText';
import { Empty, Pill, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addDays, dayDiff } from '@/lib/claims';
import { monthLabel } from '@/lib/finance';
import { fmtDay, fmtNum } from '@/lib/format';
import { monthsLater, yearAhead, type Deal } from '@/lib/property';
import { loadCalls, loadDeals, loadExpected, loadFinish, loadMoney, loadNames, loadReceipts, loadSettings, type Call } from '@/lib/property-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { billRents } from '../actions';
import DealPanel, { reminder } from '../DealPanel';
import { BuildingPick, NoSight, short, sums } from '../parts';

type SP = { b?: string; id?: string; do?: string };

/** Whom to call today, what comes in this month, and what the next twelve months bring. */
export default async function Collections(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const rights = await loadRights(supabase, 'property');
  if (!rights.has('property.deals.view')) return <div><PageTitle title={tx('Collections')} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const today = todayIst(), month = `${today.slice(0, 7)}-01`, next = monthsLater(month, 1);
  const [deals, money, names, set, calls, got, expected, rents] = await Promise.all([loadDeals(supabase), loadMoney(supabase), loadNames(supabase), loadSettings(supabase), loadCalls(supabase), loadReceipts(supabase, { from: month }), sp.b ? [] : loadExpected(supabase),
    supabase.from('re_dues').select('deal_id, period, amount, invoice_id').eq('kind', 'rent').in('period', [month, next]).then((r) => (r.data ?? []) as { deal_id: string; period: string; amount: number; invoice_id: string | null }[])]);
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ b: sp.b, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/property/money${x.size ? `?${x}` : ''}`; };
  const by = new Map(deals.map((d) => [d.id, d])), mine = deals.filter((d) => d.status !== 'cancelled' && (!sp.b || names.unit(d.unit_id)?.building_id === sp.b)), m = (d: Deal) => money.get(d.id);
  const last = new Map<string, Call>(), word = new Map<string, string>(); for (const c of calls) { if (!last.has(c.deal_id)) last.set(c.deal_id, c); if (c.promise_on && !word.has(c.deal_id)) word.set(c.deal_id, c.promise_on); }
  const promised = (d: Deal) => word.get(d.id) ?? null, broken = (d: Deal) => { const p = promised(d); return !!p && p < today; }, waits = (d: Deal) => { const p = promised(d); return !!p && p >= today; };
  const late = mine.filter((d) => (m(d)?.late ?? 0) > 0.5).sort((a, b) => Number(waits(a)) - Number(waits(b)) || m(b)!.late - m(a)!.late), soon = mine.filter((d) => m(d)?.month_n).sort((a, b) => m(a)!.next_on!.localeCompare(m(b)!.next_on!));
  const sum = (l: Deal[], k: 'late' | 'in_week' | 'in_month') => sums(l.map((d) => [d.currency, m(d)?.[k] ?? 0])), week = soon.filter((d) => m(d)!.in_week > 0.5), oldest = late.map((d) => m(d)!.late_since!).sort()[0], came = got.filter((r) => !r.cancelled_on && r.method !== 'offset' && mine.some((d) => d.id === r.deal_id));
  const years = [...new Set(expected.map((e) => e.currency))].map((c) => ({ c, ...yearAhead(expected, c, today) })).sort((a, b) => b.later + b.months.reduce((n, x) => n + x.sale + x.lease, 0) - a.later - a.months.reduce((n, x) => n + x.sale + x.lease, 0)), chosen = by.get(sp.id ?? '') ?? null, cashier = rights.has('property.money.change'), finish = chosen?.kind === 'sale' ? await loadFinish(supabase) : null;
  const toBill = (p: string) => rents.filter((r) => r.period === p && !r.invoice_id && by.get(r.deal_id)?.status === 'active'), bills = [month, next].map((p) => ({ p, l: toBill(p) })).filter((x) => x.l.length && set.books_from && addDays(monthsLater(x.p, 1), -1) >= set.books_from);
  const Row = ({ d, children }: { d: Deal; children: React.ReactNode }) => <li className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-2.5 text-[13px] lg:grid-cols-[minmax(0,1.1fr)_160px_minmax(0,1.2fr)_264px] ${chosen?.id === d.id ? 'bg-gold/10' : ''}`}><Link href={url({ id: d.id })} scroll={false} className="min-w-0 hover:text-gold"><span className="block truncate text-[14px] font-medium">{d.person}</span><span className="block truncate text-[12px] text-muted">{d.kind === 'sale' ? tx('Sale') : tx('Rent payment')} · {names.name(d.unit_id)}</span></Link>{children}</li>;
  return (
    <div>
      <PageTitle title={tx('Collections')} sub={tx('Whom to call today, and what comes in next')}><BuildingPick buildings={names.buildings} cur={sp.b} /></PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Late')} value={late.length ? sum(late, 'late') : 0} icon={HandCoins} tone={late.length ? 'danger' : 'ok'} sub={late.length ? tx('{n} people, the oldest since {d}', { n: late.length, d: fmtDay(oldest) }) : tx('everybody has paid')} />
          <Stat label={tx('Due in 7 days')} value={week.length ? sum(week, 'in_week') : 0} icon={CalendarClock} sub={tx('{n} buyers and tenants', { n: week.length })} />
          <Stat label={tx('Due in 30 days')} value={soon.length ? sum(soon, 'in_month') : 0} icon={CalendarDays} sub={tx('{n} payments', { n: soon.reduce((a, d) => a + m(d)!.month_n, 0) })} />
          <Stat label={tx('Received in {m}', { m: monthLabel(month.slice(0, 7)) })} value={came.length ? sums(came.map((r) => [by.get(r.deal_id)!.currency, r.amount])) : 0} icon={Banknote} tone="ok" sub={tx('without what was set off')} />
        </StatGrid>

        <Section title={tx('Late payments')} n={late.length} sub={tx('The largest first; somebody who promised a day waits below until it has passed')} pad={false}>
          {late.length ? <ul className="divide-y divide-border/60">{late.map((d) => { const x = m(d)!, c = last.get(d.id); return (
            <Row key={d.id} d={d}><span className="text-end"><span className="block font-medium tabular-nums text-danger">{fmtNum(x.late, 0)} {d.currency}</span><span className="block text-[12px] text-muted">{tx('for {n} days', { n: dayDiff(x.late_since!, today) })}{x.late_n > 1 && ` · ${tx('{n} payments', { n: x.late_n })}`}</span></span>
              <span className="col-span-2 min-w-0 text-[12px] lg:col-span-1">{c ? <><span className="text-muted">{fmtDay(c.called_on)}: </span>{c.note}{promised(d) && <span className="ms-1"><Pill tone={broken(d) ? 'danger' : 'info'}>{broken(d) ? tx('did not keep {d}', { d: fmtDay(promised(d)) }) : tx('promised for {d}', { d: fmtDay(promised(d)) })}</Pill></span>}</> : d.vendor_id ? <span className="text-muted">{tx('Pays from its progress payments')}</span> : <span className="text-muted">{tx('Nobody has called yet')}</span>}</span>
              <span className="col-span-2 flex flex-wrap gap-2 lg:col-span-1 lg:justify-end">{cashier && <Link href={url({ id: d.id, do: 'call' })} scroll={false} className="btn-ghost">{tx('Note a call')}</Link>}<CopyText text={reminder(d, x, names.name(d.unit_id))} label={tx('Reminder')} /></span></Row>); })}</ul>
            : <Empty compact title={tx('Nobody is late')} />}
        </Section>

        {years.map((year) => { const top = Math.max(1, ...year.months.map((x) => x.sale + x.lease)); return <Section key={year.c} title={years.length > 1 ? `${tx('The next twelve months')} · ${year.c}` : tx('The next twelve months')} sub={[tx('What the payment plans and leases bring if everybody pays on the day; rents at today’s amount'), year.later > 0.5 ? tx('{a} more after that', { a: short(year.later, year.c) }) : null].filter(Boolean).join(' · ')}>
          <div className="mb-3 flex gap-4 text-[12px] text-muted"><span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-[10px] w-[10px] rounded-sm bg-gold" />{tx('Sales')}</span><span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-[10px] w-[10px] rounded-sm bg-accent" />{tx('Rents')}</span></div>
          <ul className="space-y-1.5">{year.months.map((x) => <li key={x.month} className="grid grid-cols-[84px_minmax(0,1fr)_110px] items-center gap-3 text-[13px]"><span className="text-muted">{monthLabel(x.month.slice(0, 7))}</span><span className="flex h-[14px] overflow-hidden rounded-md track"><span className="bg-gold" style={{ width: `${(x.sale / top) * 100}%` }} title={`${tx('Sales')}: ${fmtNum(x.sale, 0)}`} /><span className="ms-[2px] bg-accent" style={{ width: `${(x.lease / top) * 100}%` }} title={`${tx('Rents')}: ${fmtNum(x.lease, 0)}`} /></span><span className="text-end tabular-nums">{short(x.sale + x.lease, year.c)}</span></li>)}</ul>
        </Section>; })}

        {bills.length > 0 && cashier && <Section title={tx('Rent invoices')} sub={tx('Drafts go to accounting; somebody there looks at them and issues them')} pad={false}>
          <ul className="divide-y divide-border/60">{bills.map(({ p, l }) => <li key={p} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px]"><span><span className="font-medium">{monthLabel(p.slice(0, 7))}</span><span className="text-muted"> · {tx('{n} rents without an invoice, {a}', { n: l.length, a: sums(l.map((r) => [by.get(r.deal_id)!.currency, Number(r.amount)])) })}</span></span><form action={billRents}><input type="hidden" name="month" value={p} /><input type="hidden" name="back" value={url({})} /><button className="btn-ghost">{tx('Prepare the invoices')}</button></form></li>)}</ul></Section>}

        <Section title={tx('Due in the next 30 days')} n={soon.length} pad={false}>
          {soon.length ? <ul className="divide-y divide-border/60">{soon.map((d) => <Row key={d.id} d={d}><span className="text-end tabular-nums">{fmtNum(m(d)!.in_month, 0)} {d.currency}</span><span className="col-span-2 text-[12px] text-muted lg:col-span-1">{fmtDay(m(d)!.next_on)} · {m(d)!.next_on === today ? tx('today') : tx('in {n} days', { n: dayDiff(today, m(d)!.next_on!) })}{m(d)!.month_n > 1 && ` · ${tx('{n} payments', { n: m(d)!.month_n })}`}</span><span className="col-span-2 flex lg:col-span-1 lg:justify-end">{cashier && <Link href={url({ id: d.id, do: 'pay' })} scroll={false} className="btn-ghost">{tx('Enter a payment')}</Link>}</span></Row>)}</ul> : <Empty compact title={tx('Nothing is due')} />}
        </Section>
      </div>
      {chosen && <DealPanel s={supabase} d={chosen} m={m(chosen)} unit={names.unit(chosen.unit_id)} building={names.building(chosen.unit_id)} name={names.name(chosen.unit_id)} finish={finish?.get(names.building(chosen.unit_id)?.project_id ?? '') ?? null} set={set} rights={rights} today={today} doing={sp.do} close={url({})} at={(k) => url({ id: chosen.id, do: k })} />}
    </div>);
}
