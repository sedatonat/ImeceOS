import Link from 'next/link';
import { CalendarClock, FileQuestion, FileX2, Wrench } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import CopyText from '@/components/CopyText';
import Files from '@/components/Files';
import { Empty, Pill, Props, Section, SidePanel, Stat, StatGrid, type Tone } from '@/components/ui';
import { money } from '@/lib/accounting';
import { requireActive } from '@/lib/session';
import { dayDiff } from '@/lib/claims';
import { loadVendors } from '@/lib/completions-server';
import { claimStatusLabel } from '@/lib/contract';
import { loadProjects } from '@/lib/design-server';
import { addMonths, monthLabel } from '@/lib/finance';
import { fmtDay, fmtNum } from '@/lib/format';
import { BILL_STATUS, check, hardlyUsed, howCounted, objection, rateText, taken, tooMuch, type Bill, type Rental } from '@/lib/rental-bills';
import { loadBills, loadDues, loadRentals } from '@/lib/rental-bills-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { decideBill, dropBill, reopenBill } from './actions';
import BillForm, { type Machine } from './BillForm';

type SP = { all?: string; m?: string; id?: string; new?: string; v?: string; edit?: string };
const sums = (list: [string, number][]) => { const by = new Map<string, number>(); for (const [c, n] of list) by.set(c, (by.get(c) ?? 0) + n); return [...by].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${fmtNum(n, 0)} ${c}`).join(' + '); };

/** The rental firm counts the days, our daily slips count them too. The two are compared before the last day to object. */
export default async function RentalInvoices(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), { data: can } = await supabase.rpc('eq_rental_can');
  if (!can) return <div><PageTitle title={tx('Rental invoice check')} /><div className="p-4 sm:p-6"><div className="card"><Empty title={tx('Amounts are not shown to you')} text={tx('This page is for the equipment department and for those with the right “Rental invoices: compare, accept, object”.')} /></div></div></div>;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m ?? '') ? sp.m! : addMonths(today.slice(0, 7), -1), running = month >= today.slice(0, 7);
  const [dues, rentals, bills, vendors, projects, rights, { data: set }, assets] = await Promise.all([loadDues(supabase, month), loadRentals(supabase), loadBills(supabase, addMonths(month < today.slice(0, 7) ? month : today.slice(0, 7), -12)), loadVendors(supabase), loadProjects(supabase), loadRights(supabase, 'equipment'),
    supabase.from('fin_company_settings').select('invoice_object_days, org_id').order('org_id', { nullsFirst: false }).limit(1).maybeSingle(), supabase.from('eq_assets').select('id, code').limit(1000).then((r) => new Map((r.data ?? []).map((a) => [a.id as string, a.code as string])))]);
  const R = new Map(rentals.map((r) => [r.id, r])), firm = (id: string) => vendors.name(id) ?? '—', days = Number(set?.invoice_object_days ?? 8), url = (o: Partial<SP>) => `/app/equipment/rental-invoices?${new URLSearchParams(Object.entries({ m: month, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const name = (r?: Rental) => (r ? `${r.asset_id && assets.get(r.asset_id) ? `${assets.get(r.asset_id)} · ` : ''}${r.description ?? r.number}` : '—'), site = (id: string | null | undefined) => projects.of(id)?.name ?? tx('Several sites');
  const here = bills.filter((b) => b.period === month), open = bills.filter((b) => b.status === 'open').sort((a, b) => a.object_by.localeCompare(b.object_by)), sel = bills.find((b) => b.id === sp.id) ?? null;
  const selDues = sel && sel.period !== month ? await loadDues(supabase, sel.period) : dues, over = (b: Bill, d = dues) => check(b, d, bills).reduce((a, l) => a + l.over, 0);
  const other = new Map((await Promise.all([...new Set(open.filter((b) => b.period !== month).map((b) => b.period))].map(async (p) => [p, await loadDues(supabase, p)] as const)))), of = (b: Bill) => over(b, b.period === month ? dues : other.get(b.period) ?? []);
  const lines = new Map(here.flatMap((b) => check(b, dues, bills).map((l) => [l.rental_id, { b, l }] as const))), none = dues.filter((d) => d.due > 0 && !lines.has(d.rental_id)), down = dues.filter((d) => d.down_days > 0);
  const year = bills.filter((b) => b.status === 'objected' && b.received_on.slice(0, 4) === today.slice(0, 4)), first = open[0], left = first ? dayDiff(today, first.object_by) : 0;
  const firms = [...new Set(dues.map((d) => d.vendor_id))].map((id) => ({ id, name: firm(id) })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const claim = sel?.claim_id ? (await supabase.from('vendor_claims').select('id, status').eq('id', sel.claim_id).maybeSingle()).data : null;
  const machines = (period: string, list: typeof dues, me?: Bill): Machine[] => list.map((d) => { const r = R.get(d.rental_id)!; return { rental: d.rental_id, vendor: d.vendor_id, site: site(d.project_id), name: name(r), how: howCounted(r.rate_basis, d), count: Math.max(d.due - taken(bills, d.rental_id, period, me), 0), currency: r.currency }; }).sort((a, b) => a.site.localeCompare(b.site, 'tr') || a.name.localeCompare(b.name, 'tr'));
  const lastDay = (b: Bill): { tone: Tone; text: string } => { const n = dayDiff(today, b.object_by), o = of(b); return n < 0 ? { tone: 'danger', text: tx('the last day has passed') } : { tone: n <= 2 ? 'danger' : o > 0 ? 'warn' : 'muted', text: n === 0 ? tx('last day to object is today') : tx('{n} days left to object', { n }) }; };
  const Row = ({ b }: { b: Bill }) => { const o = of(b), t = lastDay(b); return (
    <li className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px] lg:grid-cols-[minmax(0,1fr)_150px_170px_210px] ${sel?.id === b.id ? 'bg-gold/10' : ''}`}>
      <Link href={url({ id: b.id })} scroll={false} className="min-w-0 hover:text-gold"><span className="block truncate font-medium">{firm(b.vendor_id)}</span><span className="block truncate text-[12px] text-muted">{b.invoice_no} · {monthLabel(b.period)} · {site(b.project_id)}</span></Link>
      <span className="text-end tabular-nums">{fmtNum(b.amount, 0)} {b.currency}</span>
      <span className={`text-end tabular-nums max-lg:col-start-1 max-lg:text-start ${o > 0 ? 'font-medium text-danger' : 'text-muted'}`}>{o > 0 ? tx('{a} above our count', { a: `${fmtNum(o, 0)} ${b.currency}` }) : tx('as our count')}</span>
      <span className="text-end">{b.status === 'open' ? <Pill tone={t.tone}>{t.text}</Pill> : <Pill tone={b.status === 'agreed' ? 'ok' : 'gold'}>{BILL_STATUS[b.status]}</Pill>}</span>
    </li>); };
  const list = [...open.filter((b) => b.period !== month), ...here.sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open') || a.object_by.localeCompare(b.object_by))];
  const S = sel ? check(sel, selDues, bills) : [], total = S.reduce((a, l) => a + l.over, 0), shown = S.map((l) => { const r = R.get(l.rental_id)!, d = selDues.find((x) => x.rental_id === l.rental_id); return { ...l, r, d, name: name(r), how: howCounted(r?.rate_basis, d) }; }).sort((a, b) => b.over - a.over || a.name.localeCompare(b.name, 'tr'));
  const letter = sel?.status === 'objected' ? objection(sel, firm(sel.vendor_id), shown.map((l) => ({ name: l.name, asked: l.amount, count: l.count, accepted: l.accepted, over: l.over, how: l.how })), days) : '';
  return (
    <div>
      <PageTitle title={tx('Rental invoice check')} sub={tx('The firm counts the days, our daily slips count them too. What nobody objects to within {n} days is accepted.', { n: days })}>
        <span className="flex items-center gap-1.5 text-[13px]"><Link href={url({ m: addMonths(month, -1) })} className="btn-ghost" aria-label={tx('Previous month')}>←</Link><span className="min-w-[92px] text-center font-medium">{monthLabel(month)}</span><Link href={url({ m: addMonths(month, 1) })} className="btn-ghost" aria-label={tx('Next month')}>→</Link></span>
        {firms.length > 0 && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Enter an invoice')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Invoices to decide')} value={open.length} icon={CalendarClock} tone={first ? (left <= 2 ? 'danger' : 'warn') : 'ok'} sub={first ? tx('last day to object: {d}', { d: fmtDay(first.object_by) }) : tx('no invoice is waiting')} />
          <Stat label={tx('Not invoiced yet')} value={none.length} icon={FileQuestion} sub={none.length ? tx('our count {a}', { a: sums(none.map((d) => [R.get(d.rental_id)!.currency, d.due])) }) : tx('every machine of the month is invoiced')} />
          <Stat label={tx('Objected this year')} value={sums(year.map((b) => [b.currency, b.objected])) || '—'} icon={FileX2} tone={year.length ? 'gold' : undefined} sub={tx('{n} of {m} invoices', { n: year.length, m: bills.filter((b) => b.received_on.slice(0, 4) === today.slice(0, 4)).length })} />
          <Stat label={tx('Breakdown days')} value={fmtNum(down.reduce((a, d) => a + d.down_days, 0), 1)} icon={Wrench} sub={down.length ? tx('on {n} machines, not paid', { n: down.length }) : tx('no machine stood broken')} />
        </StatGrid>
        <Section title={tx('Invoices')} n={list.length} pad={false}>{list.length ? <ul className="divide-y divide-border/60">{list.map((b) => <Row key={b.id} b={b} />)}</ul> : <Empty compact title={tx('No invoice for this month yet')} text={tx('When it arrives, enter it the same day: the days to object run from the day it arrived.')} />}</Section>
        {firms.map((f) => { const mine = dues.filter((d) => d.vendor_id === f.id).map((d) => ({ d, r: R.get(d.rental_id)!, x: lines.get(d.rental_id) })).sort((a, b) => (b.x?.l.over ?? 0) - (a.x?.l.over ?? 0) || site(a.d.project_id).localeCompare(site(b.d.project_id), 'tr') || a.r.number.localeCompare(b.r.number)); return (
          <Section key={f.id} title={f.name} n={mine.length} pad={false} sub={`${running ? tx('our count until today {a}', { a: sums(mine.map((m) => [m.r.currency, m.d.due])) || '0' }) : tx('our count {a}', { a: sums(mine.map((m) => [m.r.currency, m.d.due])) || '0' })}`} action={mine.some((m) => !m.x) ? <Link href={url({ new: '1', v: f.id })} scroll={false} className="btn-ghost">{tx('Enter its invoice')}</Link> : undefined}>
            <ul className="divide-y divide-border/60">{mine.map(({ d, r, x }) => (
              <li key={d.rental_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2 text-[13px] lg:grid-cols-[minmax(0,1fr)_minmax(0,260px)_130px_130px_190px]">
                <span className="min-w-0"><span className="block truncate font-medium">{name(r)}</span><span className="block truncate text-[12px] text-muted">{site(d.project_id)} · {rateText(r)}</span></span>
                <span className="hidden min-w-0 text-[12px] text-muted lg:block"><span className="block truncate" title={howCounted(r.rate_basis, d)}>{howCounted(r.rate_basis, d)}</span>{hardlyUsed(d) ? <Link href="/app/equipment/rentals" className="block truncate text-danger hover:underline">{tx('{n} hours of work: send it back?', { n: fmtNum(d.work_h, 0) })}</Link> : d.no_slip > 3 ? <span className="block truncate text-warn">{tx('{n} working days without a slip', { n: d.no_slip })}</span> : null}</span>
                <span className="hidden text-end tabular-nums lg:block">{fmtNum(d.due, 0)}<span className="block text-[11px] text-muted">{tx('our count')}</span></span>
                <span className="hidden text-end tabular-nums lg:block">{x ? fmtNum(x.l.amount, 0) : '—'}<span className="block text-[11px] text-muted">{tx('invoice')}</span></span>
                <span className="text-end">{!x ? <Pill>{running ? tx('month is running') : tx('not invoiced yet')}</Pill> : <Link href={url({ id: x.b.id })} scroll={false}>{x.l.over > 0 ? <Pill tone={x.b.status === 'open' ? 'danger' : 'gold'}>{x.b.status === 'open' ? tx('{a} too much', { a: fmtNum(x.l.over, 0) }) : tx('{a} objected', { a: fmtNum(x.l.over, 0) })}</Pill> : <Pill tone="ok">{x.l.accepted > 0 ? tx('{a} accepted', { a: fmtNum(x.l.accepted, 0) }) : x.l.amount < x.l.count - 1 ? tx('below our count') : tx('as our count')}</Pill>}</Link>}</span>
              </li>))}</ul>
          </Section>); })}
        {!firms.length && <div className="card"><Empty title={tx('No machine was on hire in this month')} action={<Link href="/app/equipment/rentals" className="btn-ghost">{tx('Rented equipment')}</Link>} /></div>}
      </div>

      {sp.new && !sel && <SidePanel wide title={tx('Enter an invoice')} sub={tx('For the machines on hire in {m}', { m: monthLabel(month) })} close={url({})}>
        {running && <p className="mb-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[13px]">{tx('This month is not over: our count runs until today. For the invoice of last month, go back one month.')}</p>}
        <BillForm period={month} today={today} firms={firms} machines={machines(month, dues)} firm={sp.v} /></SidePanel>}
      {sel && sp.edit && sel.status === 'open' && <SidePanel wide title={tx('Change the invoice')} sub={`${firm(sel.vendor_id)} · ${monthLabel(sel.period)}`} close={url({ id: sel.id })}><BillForm period={sel.period} today={today} firms={[]} machines={machines(sel.period, selDues, sel)} bill={sel} /></SidePanel>}
      {sel && !(sp.edit && sel.status === 'open') && <SidePanel wide title={firm(sel.vendor_id)} sub={`${sel.invoice_no} · ${monthLabel(sel.period)}`} close={url({})} actions={sel.status === 'open' ? <Link href={url({ id: sel.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link> : undefined}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">{sel.status === 'open' ? <Pill tone={lastDay(sel).tone}>{lastDay(sel).text}</Pill> : <Pill tone={sel.status === 'agreed' ? 'ok' : 'gold'}>{BILL_STATUS[sel.status]}</Pill>}{sel.invoice_id && <Link href={`/app/cost/invoices/${sel.invoice_id}`} className="text-[13px] text-gold hover:underline">{tx('Open the invoice in Cost')} →</Link>}</div>
          <Props rows={[[tx('Invoice date'), fmtDay(sel.invoice_date)], [tx('Arrived on'), fmtDay(sel.received_on)], [tx('Last day to object'), fmtDay(sel.object_by)], [tx('Due date'), fmtDay(sel.due_date)], [tx('Amount without VAT'), `${money(sel.amount)} ${sel.currency}`], ...(sel.note ? [[tx('Note'), sel.note] as [string, string]] : [])]} />
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Machine')}</th><th className="!text-end">{tx('Our count')}</th><th className="!text-end">{tx('On the invoice')}</th><th className="!text-end">{tx('Too much')}</th></tr></thead>
            <tbody>{firstRows(shown, sp).map((l) => <tr key={l.rental_id}><td><span className="block font-medium">{l.name}</span><span className="block text-[12px] text-muted">{site(l.r?.project_id)} · {l.how}</span>{l.accepted > 0 && <span className="block text-[12px]">{tx('{a} accepted: {r}', { a: money(l.accepted), r: l.reason ?? '' })}</span>}</td><td className="text-end tabular-nums">{money(l.count)}</td><td className="text-end tabular-nums">{money(l.amount)}</td><td className={`text-end tabular-nums ${l.over > 0 ? 'font-semibold text-danger' : 'text-muted'}`}>{l.over > 0 ? money(l.over) : '—'}</td></tr>)}</tbody>
            <tfoot><tr className="font-semibold"><td>{tx('Total')} ({sel.currency})</td><td className="text-end tabular-nums">{money(S.reduce((a, l) => a + l.count, 0))}</td><td className="text-end tabular-nums">{money(sel.amount)}</td><td className={`text-end tabular-nums ${total > 0 ? 'text-danger' : ''}`}>{total > 0 ? money(total) : '—'}</td></tr></tfoot></table><MoreRows of={shown.length} /></div>
          {sel.status === 'open' && sel.period >= today.slice(0, 7) && <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[13px]">{tx('This month is not over: our count runs until today.')}</p>}
          {sel.status === 'open' && <form action={decideBill}><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="period" value={month} /><input type="hidden" name="expect" value={total.toFixed(2)} />
            {total > 0 ? <ConfirmButton className="btn-gold w-full" title={tx('Object to {a}?', { a: `${money(total)} ${sel.currency}` })} message={tx('The difference is recorded as a claim against the firm. The text to send is ready in the next step.')} confirmLabel={tx('Object')}>{tx('Object to {a}', { a: `${money(total)} ${sel.currency}` })}</ConfirmButton> : <button className="btn-gold w-full">{tx('The invoice is right')}</button>}
            {total > 0 && <p className="mt-1.5 text-[12px] text-muted">{tx('If a part of it is right, press Edit and say why.')}</p>}</form>}
          {sel.status === 'objected' && <div className="space-y-2"><p className="text-[13px] font-semibold">{tx('Text for the firm')}</p>
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-canvas p-3 font-sans text-[13px]">{letter}</pre>
            <div className="flex flex-wrap items-center gap-2"><CopyText text={letter} label={tx('Copy the text')} /><Link href={`/app/vendors/claims?q=${encodeURIComponent(firm(sel.vendor_id))}`} className="text-[13px] text-gold hover:underline">{claim ? tx('Claim: {s}', { s: claimStatusLabel(claim.status) }) : tx('Open the claim')} →</Link></div>
            <p className="text-[12px] text-muted">{tx('Send it by registered e-mail, notary or registered letter, so that the date can be proved. A commercial e-invoice can also be rejected in the e-invoice system.')}</p></div>}
          <Section title={tx('Files')} sub={tx('The invoice and the delivery notes')}><Files supabase={supabase} type="eq_rental_bill" id={sel.id} back={url({ id: sel.id })} can={rights.has('equipment.rental_bills.change')} /></Section>
          <div className="flex flex-wrap gap-2">{sel.status === 'open' ? <form action={dropBill}><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="period" value={month} /><ConfirmButton className="text-[12px] text-danger" title={tx('Delete this invoice?')} message={tx('It is taken out of Cost as well.')}>{tx('Delete')}</ConfirmButton></form>
            : <form action={reopenBill}><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="period" value={month} /><button className="btn-ghost">{tx('Open it again')}</button></form>}</div>
        </div></SidePanel>}
    </div>
  );
}
