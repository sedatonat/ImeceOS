import Link from 'next/link';
import { FileQuestion, Layers, Scale, Truck } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { money } from '@/lib/accounting';
import { addDays, dayDiff } from '@/lib/claims';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { responsibilities } from '@/lib/incoterms';
import { sums } from '@/lib/money-sums';
import { median } from '@/lib/procurement';
import { abroad, addOn, arrived, COST_KIND, COST_KINDS, DEARER, extra, lanes, missing, overAgreed, unusual, usual, weCarry, type CostKind, type RealCost } from '@/lib/real-cost';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { percent } from '@/lib/supply-chain';
import { todayIst } from '@/lib/day';
import { loadRealCosts, loadUnshared } from '@/lib/supply-gaps-server';
import { L, tx } from '@/lib/tx';
import { PageTitle } from '../PageTitle';
import { removeCost, saveCost } from './actions';

/** Shares are kept as parts of one. */
const share = (n: number | null | undefined, d = 0) => percent(n === null || n === undefined ? n : n * 100, d);
type SP = { v?: string; p?: string; id?: string; new?: string };
// Four groups are enough to see where the money goes; the panel of an order lists all kinds.
const GROUPS: { k: string; l: string; kinds: CostKind[]; c: string }[] = L([
  { k: 'carry', l: 'Carriage', kinds: ['freight', 'inland'], c: 'bg-[var(--k1)]' }, { k: 'customs', l: 'Customs and duty', kinds: ['customs', 'duty'], c: 'bg-[var(--k2)]' },
  { k: 'wait', l: 'Port and waiting', kinds: ['port', 'waiting'], c: 'bg-[var(--k3)]' }, { k: 'rest', l: 'Insurance and other', kinds: ['insurance', 'other'], c: 'bg-[var(--k4)]' }]);
const country = (c: string | null) => c ?? '?';

/** What the goods really cost on site: the order plus freight, customs, duty, waiting and insurance. */
export default async function RealCostPage(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), from = addDays(today, -365);
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, p: sp.p, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/supply-chain/real-cost${q ? `?${q}` : ''}`; };
  const [price, rights, all, unshared, projects] = await Promise.all([supabase.rpc('can_see_price'), loadRights(supabase, 'logistics'), loadRealCosts(supabase, from), loadUnshared(supabase, from), loadProjects(supabase)]);
  const title = tx('Real cost of an order'), sub = tx('The price on the order is not what the material costs on site. Freight, customs, duty and waiting are added here, order by order.');
  if (!price.data) return <div><PageTitle title={title} sub={sub} /><div className="p-4 sm:p-6"><div className="card"><Empty title={tx('Amounts are not shown to you')} text={tx('This page is for those who may see prices.')} /></div></div></div>;
  const can = rights.has('logistics.logistics_costs.create'), drop = rights.has('logistics.logistics_costs.delete'), routes = lanes(all, today), sites = [...new Set(all.map((o) => o.project_id))].map((id) => ({ id, name: projects.of(id)?.name ?? '—' })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const list = all.filter((o) => !sp.p || o.project_id === sp.p), priced = list.filter((o) => arrived(o) && o.costs.length), wait = list.filter((o) => missing(o, today).length).sort((a, b) => a.last_on!.localeCompare(b.last_on!)), checked = priced.filter((o) => overAgreed(o) !== null), dearer = checked.filter((o) => overAgreed(o)! > DEARER);
  const view = sp.v === 'missing' || sp.v === 'routes' ? sp.v : 'orders', rows = view === 'missing' ? wait : [...priced].sort((a, b) => Number(unusual(routes, b)) - Number(unusual(routes, a)) || (b.last_on ?? '').localeCompare(a.last_on ?? '')), top = Math.max(0.01, ...rows.slice(0, 100).map((o) => addOn(o) ?? 0));
  const sel = all.find((o) => o.id === sp.id) ?? null, terms = sel ? responsibilities(sel.term) : null, form = can && sp.new === '1' && !sel, typical = median(priced.map((o) => addOn(o)!));
  const group = (o: RealCost, kinds: CostKind[]) => (o.carried > 0 ? o.costs.filter((c) => kinds.includes(c.kind)).reduce((a, c) => a + (c.own ?? 0), 0) / o.carried : 0);
  const Parts = ({ of, max, sum }: { of: (k: CostKind[]) => number; max: number; sum: number }) => <span className="flex h-3 w-full gap-[2px]" aria-hidden>{GROUPS.map((g) => { const v = of(g.kinds); return v > 0.0005 ? <span key={g.k} title={`${g.l}: ${share(v, 1)}`} className={`h-full first:rounded-s-sm last:rounded-e-sm ${g.c}`} style={{ width: `${(v / max) * 100}%` }} /> : null; })}<span className="sr-only">{share(sum, 1)}</span></span>;
  const who = (p?: 'seller' | 'buyer') => (p === 'seller' ? tx('the supplier') : tx('we do'));
  return (
    <div>
      <PageTitle title={title} sub={sub}>
        {sites.length > 1 && <form className="flex items-center gap-2" data-nodraft>{sp.v && <input type="hidden" name="v" value={sp.v} />}<select name="p" defaultValue={sp.p ?? ''} aria-label={tx('Project')} className="input !w-56"><option value="">{tx('All projects')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><button className="btn-ghost">{tx('Show')}</button></form>}
        {can && <Link href={url({ new: '1', id: undefined })} scroll={false} className="btn-gold">{tx('Enter an invoice')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Usual add-on')} value={priced.length ? share(typical, 1) : '—'} icon={Layers} sub={tx('on the price of the goods, last 12 months')} />
          <Stat label={tx('Arrived, invoice missing')} value={wait.length} icon={FileQuestion} tone={wait.length ? 'warn' : 'ok'} href={url({ v: 'missing', id: undefined })} sub={wait.length ? tx('the oldest came {n} days ago', { n: dayDiff(wait[0].last_on!, today) }) : tx('every freight and customs invoice is in')} />
          <Stat label={tx('Dearer than agreed')} value={dearer.length} icon={Truck} tone={dearer.length ? 'danger' : 'ok'} sub={tx('of {n} freight invoices with a trip price', { n: checked.length })} />
          <Stat label={tx('Not on any order')} value={unshared.length} icon={Scale} tone={unshared.length ? 'warn' : 'ok'} sub={unshared.length ? sums(unshared.map((c) => ({ amount: c.left, cur: c.currency }))) : tx('every invoice is shared out')} />
        </StatGrid>
        <div className="card">
          <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k === 'orders' ? undefined : k, id: undefined })} tabs={[{ k: 'orders', l: tx('Orders'), n: priced.length, tone: 'ok' }, { k: 'missing', l: tx('Invoice missing'), n: wait.length, tone: 'warn' }, { k: 'routes', l: tx('By route'), n: routes.length, tone: 'info' }]} /></div>
          {view !== 'missing' && <ul className="flex flex-wrap gap-x-4 gap-y-1 px-4 pt-3 text-[12px] text-muted">{GROUPS.map((g) => <li key={g.k} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${g.c}`} />{g.l}</li>)}</ul>}
          {view === 'routes' ? (routes.length ? <ul className="divide-y divide-border/60">{routes.map((l) => (
            <li key={l.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 text-[13px] lg:grid-cols-[260px_minmax(0,1fr)_90px_110px]">
              <span><b className="font-medium">{country(l.from)} → {country(l.to)}</b><span className="block text-[12px] text-muted">{l.ours ? tx('we pay the carriage') : tx('the supplier pays the carriage')}</span></span>
              <span className="hidden lg:block"><Parts of={(ks) => ks.reduce((a, k) => a + l.parts[k], 0)} max={Math.max(...routes.map((x) => x.total), 0.01)} sum={l.total} /></span>
              <b className="text-end text-[15px] font-semibold tabular-nums">{share(l.total, 1)}</b><span className="text-end text-[12px] text-muted max-lg:col-span-2">{tx('{n} orders', { n: l.n })}</span></li>))}
            <li className="px-4 py-3 text-[12px] text-muted">{tx('Add this share to an offer that does not include the carriage before you compare it with one that does.')}</li></ul> : <Empty title={tx('Not enough invoices yet')} text={tx('The usual add-on of a route appears once its orders have their freight and customs invoices.')} />)
          : rows.length ? <ul className="divide-y divide-border/60">{rows.slice(0, 100).map((o) => { const a = addOn(o), u = usual(routes, o), odd = unusual(routes, o), over = overAgreed(o), gaps = missing(o, today); return (
            <li key={o.id}><Link href={url({ id: o.id })} scroll={false} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px] hover:bg-surface-2/50 lg:grid-cols-[minmax(0,1fr)_150px_minmax(0,220px)_64px_210px] ${sel?.id === o.id ? 'bg-gold/10' : ''}`}>
              <span className="min-w-0"><b className="block truncate font-medium">{o.title}</b><span className="block truncate text-[12px] text-muted">{[o.vendor, o.number, `${country(o.from)} → ${country(o.to)}`].filter(Boolean).join(' · ')}</span></span>
              <span className="text-end tabular-nums">{money(o.carried)} {o.cur}</span>
              <span className="hidden lg:block">{view === 'orders' ? <Parts of={(ks) => group(o, ks)} max={top} sum={a ?? 0} /> : <span className="text-[12px] text-muted">{tx('came on {d}', { d: fmtDay(o.last_on) })}</span>}</span>
              <b className="hidden text-end font-semibold tabular-nums lg:block">{a === null ? '—' : share(a, 1)}</b>
              <span className="flex items-center gap-2 max-lg:col-span-2 lg:justify-end">{a !== null && <b className="font-semibold tabular-nums lg:hidden">+{share(a, 1)}</b>}{gaps.length ? <Pill tone="warn">{tx('missing: {l}', { l: gaps.map((k) => COST_KIND[k]).join(', ') })}</Pill> : odd ? <Pill tone="danger">{tx('usually {p}', { p: share(u!.total, 1) })}</Pill> : over !== null && over > DEARER ? <Pill tone="danger">{tx('freight {p} over the price', { p: share(over) })}</Pill> : <Pill tone="ok">{tx('as usual')}</Pill>}</span></Link></li>); })}</ul>
          : <Empty title={view === 'missing' ? tx('No invoice is missing') : tx('No freight or customs invoice yet')} text={view === 'missing' ? undefined : tx('Enter the first one with the button above; it is shared out over the orders by weight or value.')} />}
          {view !== 'routes' && rows.length > 100 && <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('The first {n} of {total} are listed.', { n: 100, total: rows.length })}</p>}
        </div>
        {unshared.length > 0 && view !== 'routes' && <Section title={tx('Not on any order')} n={unshared.length} pad={false} sub={tx('These invoices were entered but not shared out; until then no order carries them')}><ul className="divide-y divide-border/60">{unshared.slice(0, 20).map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]"><span className="min-w-0"><b className="font-medium">{c.company}</b><span className="block text-[12px] text-muted">{[COST_KIND[c.kind as CostKind], c.invoice_no, fmtDay(c.invoice_date)].filter(Boolean).join(' · ')}</span></span>
            <span className="flex items-center gap-4"><span className="tabular-nums">{fmtNum(c.left, 0)} {c.currency}</span>{c.voyage_id && <Link href={`/app/shipments/voyages/${c.voyage_id}?sekme=maliyet`} className="text-gold hover:underline">{tx('Share it out')} →</Link>}</span></li>))}</ul></Section>}
      </div>

      {sel && <SidePanel wide title={sel.title} sub={[sel.number, sel.vendor, projects.of(sel.project_id)?.name].filter(Boolean).join(' · ')} close={url({ id: undefined })} actions={<Link href={`/app/orders/${sel.id}`} className="btn-ghost">{tx('Order')}</Link>}>
        <div className="space-y-5">
          <Section title={tx('From the price to the cost on site')} pad={false}>
            <ul className="divide-y divide-border/60 text-[13px]">
              <li className="flex items-center justify-between px-4 py-2.5"><span>{sel.carried < sel.worth - 1 ? tx('Goods carried so far') : tx('Goods')}</span><b className="font-medium tabular-nums">{money(sel.carried)} {sel.cur}</b></li>
              {sel.costs.map((c) => <li key={c.id} className="flex items-center gap-3 px-4 py-2.5"><span className="min-w-0 flex-1">{COST_KIND[c.kind]}<span className="block truncate text-[12px] text-muted">{[c.firm, c.no, fmtDay(c.on), c.cur === sel.cur ? '' : `${money(c.amount)} ${c.cur}`].filter(Boolean).join(' · ')}</span></span><span className="text-end tabular-nums">{c.own === null ? '—' : `${money(c.own)} ${sel.cur}`}</span>
                {drop && <form action={removeCost}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="back" value={url({ id: sel.id })} /><ConfirmButton className="text-[12px] text-danger hover:underline" title={tx('Take this invoice back?')} message={tx('It leaves every order it was shared out to. The file of the supplier is not touched.')} confirmLabel={tx('Take it back')}>{tx('Take it back')}</ConfirmButton></form>}</li>)}
              {!sel.costs.length && <li className="px-4 py-3 text-muted">{tx('No freight or customs invoice has been entered for this order.')}</li>}
              <li className="flex items-center justify-between bg-surface-2/50 px-4 py-2.5"><b className="font-semibold">{tx('Cost on site')}</b><b className="font-semibold tabular-nums">{money(sel.carried + extra(sel))} {sel.cur}{addOn(sel) !== null && <span className="ms-2 text-[12px] font-normal text-muted">+{share(addOn(sel), 1)}</span>}</b></li>
            </ul></Section>
          <Props rows={[[tx('Route'), `${country(sel.from)} → ${country(sel.to)}`], [tx('Usual add-on of this route'), usual(routes, sel) ? share(usual(routes, sel)!.total, 1) : tx('not enough orders yet')], [tx('Price agreed for the trip'), sel.agreed === null ? '—' : `${money(sel.agreed)} ${sel.cur}`],
            [tx('Shipments'), sel.n ? tx('{a} of {n} at the site', { a: sel.here, n: sel.n }) : tx('none recorded')], ...(terms ? [[tx('Delivery term'), terms.code], [tx('Who pays the carriage'), weCarry(sel) ? tx('we do') : who(terms.mainCarriage)], ...(abroad(sel) ? [[tx('Who clears the import'), who(terms.importClearance)] as [string, string]] : []), [tx('Who insures the way'), who(terms.insurance)]] as [string, string][] : [])]} />
          {sel.costs.some((c) => c.own === null) && <p className="text-[12px] text-warn">{tx('For one of the invoices there is no exchange rate of that day, so it is not in the total.')}</p>}
          {can && <CostEntry orders={[sel]} one />}
        </div></SidePanel>}
      {form && <SidePanel wide title={tx('Enter an invoice')} sub={tx('One invoice can belong to several orders that came on the same vehicle')} close={url({ new: undefined })}><CostEntry orders={[...wait, ...list.filter((o) => arrived(o) && !missing(o, today).length).sort((a, b) => (b.last_on ?? '').localeCompare(a.last_on ?? ''))].slice(0, 60)} /></SidePanel>}
    </div>
  );

  function CostEntry({ orders, one }: { orders: RealCost[]; one?: boolean }) {
    return (
      <form action={saveCost} data-reset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {one ? <><input type="hidden" name="order" value={orders[0].id} /><p className="text-[13px] font-semibold sm:col-span-2">{tx('Add an invoice to this order')}</p></>
          : <fieldset className="sm:col-span-2"><legend className="label">{tx('Which orders did it carry?')}</legend><div className="max-h-64 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border">{orders.map((o) => <label key={o.id} className="flex items-center gap-3 px-3 py-2 text-[13px]"><input type="checkbox" name="order" value={o.id} /><span className="min-w-0 flex-1"><span className="block truncate">{o.title}</span><span className="block truncate text-[12px] text-muted">{[o.vendor, o.number, tx('came on {d}', { d: fmtDay(o.last_on) })].filter(Boolean).join(' · ')}</span></span></label>)}</div></fieldset>}
        <Field label={tx('What is it for?')} required><select name="kind" className="input">{COST_KINDS.map((k) => <option key={k} value={k}>{COST_KIND[k]}</option>)}</select></Field>
        <Field label={tx('Firm on the invoice')} required><input name="company" required maxLength={160} className="input" /></Field>
        <Field label={tx('Invoice no.')} required><input name="number" required maxLength={60} className="input" /></Field><Field label={tx('Invoice date')} required><DateField name="on" required max={today} defaultValue={today} /></Field>
        <Field label={tx('Amount without VAT')} required><input name="amount" required inputMode="decimal" className="input" /></Field><Field label={tx('Currency')}><select name="currency" className="input">{['EUR', 'USD', 'TRY', 'RUB', 'IQD', 'GBP'].map((c) => <option key={c}>{c}</option>)}</select></Field>
        {!one && <Field label={tx('Share it out by')}><select name="basis" className="input"><option value="weight">{tx('Weight')}</option><option value="value">{tx('Value of the goods')}</option><option value="equal">{tx('Equal parts')}</option></select></Field>}
        <Field label={tx('Note')}><input name="note" maxLength={300} className="input" /></Field>
        <button className={`sm:col-span-2 ${one ? 'btn-ghost' : 'btn-gold'}`}>{tx('Save')}</button>
      </form>);
  }
}
