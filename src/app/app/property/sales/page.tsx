import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Banknote, FileKey2, HandCoins, Tag } from 'lucide-react';
import { Bar, Empty, Pill, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum } from '@/lib/format';
import { pctPaid, saleStep, type SaleStep } from '@/lib/property';
import { loadDeals, loadFinish, loadMoney, loadNames, loadSettings } from '@/lib/property-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import DealPanel from '../DealPanel';
import { BuildingPick, NoSight, short, sums } from '../parts';

type SP = { b?: string; t?: string; id?: string; do?: string; q?: string };
const TONE: Record<SaleStep, Tone> = { late: 'danger', deed_due: 'warn', paying: 'info', done: 'ok', cancelled: 'muted' };

/** Every sale with what is paid, what comes next, and whether the keys and the title deed are given. */
export default async function Sales(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const rights = await loadRights(supabase, 'property');
  if (!rights.has('property.deals.view')) return <div><PageTitle title={tx('Sales')} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const today = todayIst(), [deals, money, names, set, finish] = await Promise.all([loadDeals(supabase, 'sale'), loadMoney(supabase), loadNames(supabase), loadSettings(supabase), loadFinish(supabase)]);
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ b: sp.b, t: sp.t, q: sp.q, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/property/sales${x.size ? `?${x}` : ''}`; };
  const words = (sp.q ?? '').toLocaleLowerCase('tr').trim(), all = deals.filter((d) => (!sp.b || names.unit(d.unit_id)?.building_id === sp.b) && (!words || `${d.person} ${d.number} ${names.name(d.unit_id)}`.toLocaleLowerCase('tr').includes(words)));
  const step = new Map(all.map((d) => [d.id, saleStep(d, money.get(d.id))])), live = all.filter((d) => d.status === 'active'), paid = (d: (typeof all)[number]) => money.get(d.id)?.received ?? 0, add = (f: (d: (typeof all)[number]) => number) => sums(live.map((d) => [d.currency, f(d)])), share = live.reduce((a, d) => a + (d.amount ? paid(d) / d.amount : 0), 0), of = (k: SaleStep) => all.filter((d) => step.get(d.id) === k);
  const LABEL: Record<SaleStep, string> = { late: tx('Late'), deed_due: tx('Paid, no deed yet'), paying: tx('Paying'), done: tx('Deed given'), cancelled: tx('Cancelled') }, ORDER: SaleStep[] = ['late', 'deed_due', 'paying', 'done', 'cancelled'];
  const tab = ORDER.includes(sp.t as SaleStep) ? (sp.t as SaleStep) : 'open', back = all.filter((d) => d.refund && !d.refunded_on);
  const shown = (tab === 'open' ? all.filter((d) => !['done', 'cancelled'].includes(step.get(d.id)!)) : of(tab)).sort((a, b) => ORDER.indexOf(step.get(a.id)!) - ORDER.indexOf(step.get(b.id)!) || (money.get(a.id)?.late_since ?? money.get(a.id)?.next_on ?? b.signed_on).localeCompare(money.get(b.id)?.late_since ?? money.get(b.id)?.next_on ?? a.signed_on));
  const chosen = deals.find((d) => d.id === sp.id) ?? null;
  if (sp.id && !chosen) { const { data } = await supabase.from('re_deals').select('kind').eq('id', sp.id).maybeSingle(); if (data?.kind === 'lease') redirect(`/app/property/rents?id=${sp.id}`); }
  return (
    <div>
      <PageTitle title={tx('Sales')} sub={tx('What every buyer has paid, what comes next, and what we still owe them')}><BuildingPick buildings={names.buildings} cur={sp.b} keep={{ t: sp.t, q: sp.q }} /><Link href={`/app/property${sp.b ? `?b=${sp.b}` : ''}`} className="btn-ghost">{tx('Unit board')}</Link></PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Sold')} value={live.length} icon={Tag} sub={tx('{a} in total', { a: add((d) => d.amount) })} />
          <Stat label={tx('Received')} value={add(paid)} icon={Banknote} bar={{ v: share, max: live.length }} sub={tx('{a} still to come', { a: add((d) => d.amount - paid(d)) })} />
          <Stat label={tx('Late payments')} value={add((d) => money.get(d.id)?.late ?? 0)} icon={HandCoins} tone={of('late').length ? 'danger' : 'ok'} sub={tx('{n} buyers', { n: of('late').length })} href={url({ t: 'late', id: undefined })} />
          <Stat label={tx('Paid, no deed yet')} value={of('deed_due').length} icon={FileKey2} tone={of('deed_due').length ? 'warn' : 'ok'} sub={of('deed_due').length ? tx('we owe them the title deed') : tx('nobody is waiting')} href={url({ t: 'deed_due', id: undefined })} />
        </StatGrid>
        {back.length > 0 && <p className="card px-4 py-3 text-[13px]">{tx('To give back after cancelled sales:')} {back.map((d, i) => <span key={d.id}>{i > 0 && ', '}<Link href={url({ t: 'cancelled', id: d.id })} scroll={false} className="text-gold hover:underline">{d.person} · {short(d.refund, d.currency)}</Link> <span className={d.refund_by && d.refund_by < today ? 'text-danger' : 'text-muted'}>({fmtDay(d.refund_by)})</span></span>)}</p>}
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3"><StatusTabs cur={tab} href={(t) => url({ t: t === 'open' ? undefined : t, id: undefined })} tabs={[{ k: 'open', l: tx('Open'), n: all.length - of('done').length - of('cancelled').length }, ...ORDER.map((k) => ({ k, l: LABEL[k], n: of(k).length }))]} />
            <form className="flex gap-2" data-nodraft>{sp.b && <input type="hidden" name="b" value={sp.b} />}{sp.t && <input type="hidden" name="t" value={sp.t} />}<input name="q" defaultValue={sp.q} placeholder={tx('Buyer, unit or number')} aria-label={tx('Search')} className="input !w-52" /></form></div>
          {shown.length ? <ul className="divide-y divide-border/60">{shown.map((d) => { const m = money.get(d.id), k = step.get(d.id)!, p = pctPaid(m); return (
            <li key={d.id}><Link href={url({ id: d.id })} scroll={false} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-2.5 text-[13px] hover:bg-gold/5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_170px_230px] ${chosen?.id === d.id ? 'bg-gold/10' : ''}`}>
              <span className="min-w-0"><span className="block truncate text-[14px] font-medium">{d.person}</span><span className="block truncate text-[12px] text-muted">{d.number} · {names.name(d.unit_id)}</span></span>
              <span className="col-span-2 lg:col-span-1">{k === 'cancelled' ? <span className="text-muted">{tx('Cancelled on {d}', { d: fmtDay(d.closed_on) })}</span> : <span className="flex items-center gap-3"><Bar value={p} tone={k === 'late' ? 'danger' : p === 100 ? 'ok' : 'gold'} ticks={false} /><span className="w-10 shrink-0 text-end tabular-nums text-muted">{tx('{n}%', { n: p })}</span></span>}</span>
              <span className="hidden text-end tabular-nums lg:block">{fmtNum(d.amount, 0)} {d.currency}</span>
              <span className="col-span-2 text-[12px] lg:col-span-1">{k === 'late' ? <Pill tone={TONE.late}>{tx('{a} since {d}', { a: short(m!.late, ''), d: fmtDay(m!.late_since) })}</Pill> : k === 'deed_due' ? <Pill tone="warn">{d.handed_on ? tx('Keys given, deed not') : tx('Keys and deed not given')}</Pill> : k === 'done' ? <Pill tone="ok">{tx('Deed given on {d}', { d: fmtDay(d.deed_on) })}</Pill> : k === 'cancelled' ? d.refund ? <Pill tone={d.refunded_on ? 'muted' : 'warn'}>{d.refunded_on ? tx('{a} given back', { a: short(d.refund, '') }) : tx('{a} to give back', { a: short(d.refund, '') })}</Pill> : null : <span className="text-muted">{m?.next_on ? tx('Next {a} on {d}', { a: short(m.next_amount, ''), d: fmtDay(m.next_on) }) : ''}</span>}</span></Link></li>); })}</ul>
            : <Empty compact title={tx('No sale here')} text={words ? tx('Nothing matches what you typed.') : tx('A unit is sold from the unit board.')} />}
        </div>
      </div>
      {chosen && <DealPanel s={supabase} d={chosen} m={money.get(chosen.id)} unit={names.unit(chosen.unit_id)} building={names.building(chosen.unit_id)} name={names.name(chosen.unit_id)} finish={finish.get(names.building(chosen.unit_id)?.project_id ?? '') ?? null} set={set} rights={rights} today={today} doing={sp.do} close={url({})} at={(k) => url({ id: chosen.id, do: k })} />}
    </div>);
}
