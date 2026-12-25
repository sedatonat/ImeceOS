import Link from 'next/link';
import { CalendarClock, FileWarning } from 'lucide-react';
import DateField from '@/components/DateField';
import PayDocs from '@/components/PayDocs';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Section, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { money } from '@/lib/accounting';
import { loadTills, tillFor } from '@/lib/cash-desk-server';
import { shortMoney } from '@/lib/cash-weeks';
import { addDays, dayDiff } from '@/lib/claims';
import { fmtDay } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { gaps, payDocs } from '@/lib/payment-docs';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { addPayment } from '../actions';
import { CostNav } from '../nav';

type Row = { kind: 'invoice' | 'hakedis'; id: string; ref: string; vendor_id: string | null; project_id: string | null; currency: string; due_date: string | null; total: number; paid: number; open_amount: number };

/** What is approved and not paid yet: this week first. Who is owed how much is one click away. */
export default async function Payments({ searchParams: sp }: { searchParams: { v?: string } }) {
  const { supabase } = await requireActive(), today = todayIst();
  const [{ data, error }, { data: vendors }, cash, { data: dates }, { data: before }, { data: letters }, { data: credits }] = await Promise.all([
    supabase.from('v_payables').select('*').gt('open_amount', 0).order('due_date', { nullsFirst: false }).limit(500),
    supabase.from('vendors').select('id, name').neq('status', 'candidate'), loadTills(supabase),
    supabase.from('fin_cash_dates').select('item, plan_on, hold, note').limit(1000),
    supabase.from('fin_payments').select('paid_on, hakedis!inner(period_end)').order('paid_on', { ascending: false }).limit(100),
    supabase.rpc('fn_letter_pays'),
    supabase.from('po_returns').select('doc_id, invoices(invoice_no, vendor_id, currency)').not('credit_id', 'is', null).is('closed_on', null).limit(500),
  ]);
  const rows = (data ?? []) as Row[], docs = await payDocs(supabase, rows as any[]), short = rows.filter((r) => gaps(docs.of(r.vendor_id, r.project_id)).length).length, name = new Map((vendors ?? []).map((v) => [v.id, v.name]));
  // A subcontractor's month has no due date: it is expected as many days after the period as the last hundred were paid
  const waits = (before ?? []).map((b: any) => dayDiff(b.hakedis.period_end, b.paid_on)), usual = waits.length ? Math.round(waits.reduce((a, n) => a + n, 0) / waits.length) : 30;
  // What the weekly cash page decided for a payment: held, or another day
  const plan = new Map((dates ?? []).map((d) => [d.item as string, d])), of = (r: Row) => plan.get(`${r.kind}:${r.id}`), byBank = new Map(((letters ?? []) as { invoice_id: string; letter_id: string; number: string | null; pay_on: string }[]).map((l) => [l.invoice_id, l])), day = (r: Row) => (of(r)?.plan_on as string | undefined) ?? byBank.get(r.id)?.pay_on ?? (r.due_date ? addDays(r.due_date, r.kind === 'hakedis' ? usual : 0) : today), sum = (l: Row[]) => l.reduce((a, r) => a + Number(r.open_amount), 0);
  // A credit note of the firm that nobody has taken off a bill yet
  const spare = new Map(((credits ?? []) as any[]).filter((c) => c.invoices).map((c) => [`${c.invoices.vendor_id}|${c.invoices.currency}`, { id: c.doc_id as string, no: c.invoices.invoice_no as string }]));
  const held = rows.filter((r) => of(r)?.hold), free = rows.filter((r) => !of(r)?.hold).sort((a, b) => day(a).localeCompare(day(b))), week = addDays(today, 7), list = { now: free.filter((r) => day(r) <= week), later: free.filter((r) => day(r) > week), held }, view = sp.v === 'later' || sp.v === 'held' ? sp.v : 'now';
  // Currencies are not mixed
  const currencies = [...new Set(rows.map((r) => r.currency))].sort((a, b) => Number(b === 'TRY') - Number(a === 'TRY') || a.localeCompare(b)), firms = new Map<string, number>();
  for (const r of rows) { const k = `${name.get(r.vendor_id ?? '') ?? '—'}|${r.currency}`; firms.set(k, (firms.get(k) ?? 0) + Number(r.open_amount)); }
  const owed = [...firms].map(([k, a]) => ({ who: k.slice(0, k.lastIndexOf('|')), cur: k.slice(k.lastIndexOf('|') + 1), a })).sort((a, b) => currencies.indexOf(a.cur) - currencies.indexOf(b.cur) || b.a - a.a);
  return (
    <div>
      <PageHead title={tx('Payment list')} kicker={tx('Open amounts of approved invoices and subcontractor progress payments, by due date')}><Link href="/app/cost/cheques?new=out" className="btn-ghost">{tx('Pay with a cheque')}</Link></PageHead>
      <CostNav at="/app/cost/payments" />
      <div className="space-y-4 p-4 sm:p-6">
        {error && <p role="alert" className="text-sm text-danger">{tx('Could not read the list: {message}', { message: error.message })}</p>}
        {!rows.length && !error ? <div className="card"><Empty title={tx('No approved records to pay.')} /></div> : <>
          <StatGrid>
            {currencies.slice(0, 3).map((c) => { const l = rows.filter((r) => r.currency === c), now = list.now.filter((r) => r.currency === c); return <Stat key={c} label={tx('Open in {c}', { c })} value={shortMoney(sum(l))} icon={CalendarClock} sub={now.length ? tx('{a} of it until {d}', { a: shortMoney(sum(now)), d: fmtDay(week) }) : tx('nothing this week')} />; })}
            <Stat label={tx('Documents missing')} value={short} icon={FileWarning} tone={short ? 'danger' : 'ok'} href="/app/vendors/documents" sub={short ? tx('payments to firms with a missing document') : tx('every firm is complete')} />
          </StatGrid>
          <div className="card">
            <div className="px-2"><StatusTabs cur={view} href={(k) => `/app/cost/payments${k === 'now' ? '' : `?v=${k}`}`} tabs={[{ k: 'now', l: tx('Due and this week'), n: list.now.length, tone: 'warn' }, { k: 'later', l: tx('Later payments'), n: list.later.length, tone: 'muted' }, { k: 'held', l: tx('Held payments'), n: held.length, tone: 'gold' }]} /></div>
            {list[view].length ? <ul className="divide-y divide-border/60">{list[view].map((r) => { const p = of(r), lc = byBank.get(r.id), n = dayDiff(today, day(r)), missing = gaps(docs.of(r.vendor_id, r.project_id)).length, mine = cash.filter((c) => c.currency === r.currency), tills = mine.length ? mine : cash; return (
              <li key={r.id} className="px-4 py-2.5 text-[13px]">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 lg:grid-cols-[minmax(0,1fr)_170px_170px_150px]">
                  <span className="min-w-0"><b className="block truncate font-medium">{name.get(r.vendor_id ?? '') ?? '—'}</b><Link href={`/app/cost/${r.kind === 'invoice' ? 'invoices' : 'progress-payments'}/${r.id}`} className="block truncate text-[12px] text-muted hover:text-gold">{r.kind === 'invoice' ? tx('Invoice') : tx('Progress payment')} {r.ref} · {r.kind === 'invoice' ? tx('due {d}', { d: fmtDay(r.due_date) }) : tx('period until {d}', { d: fmtDay(r.due_date) })}</Link></span>
                  <span className="hidden text-end lg:block">{missing > 0 && <Pill tone="danger">{tx('{n} documents missing', { n: missing })}</Pill>}</span>
                  <span className="text-end tabular-nums"><b className="block font-medium">{money(r.open_amount)} {r.currency}</b>{Number(r.paid) > 0 && <span className="block text-[12px] text-muted">{tx('{a} already paid', { a: money(r.paid) })}</span>}</span>
                  <span className="max-lg:col-span-2 lg:text-end">{p?.hold ? <Pill tone="gold">{tx('on hold')}</Pill> : <Pill tone={n < 0 ? 'danger' : n <= 7 ? 'warn' : 'muted'}>{n < 0 ? tx('{n} days past due', { n: -n }) : n === 0 ? tx('due today') : tx('in {n} days', { n })}</Pill>}</span>
                </div>
                {p && <p className="mt-0.5 text-[12px] text-gold">{p.hold ? tx('Held on the weekly cash page') : tx('planned for {d}', { d: fmtDay(p.plan_on) })}{p.note ? ` · ${p.note}` : ''} <Link href="/app/cost/cash-weeks" className="hover:underline">→</Link></p>}
                {spare.has(`${r.vendor_id}|${r.currency}`) && <p className="mt-0.5 text-[12px] text-warn">{tx('Their credit note {n} is not used yet: take it off before you pay.', { n: spare.get(`${r.vendor_id}|${r.currency}`)!.no })} <Link href={`/app/procurement/returns?id=${spare.get(`${r.vendor_id}|${r.currency}`)!.id}`} className="hover:underline">→</Link></p>}
                {lc ? <p className="mt-0.5 text-[12px] text-gold">{tx('No transfer: the bank pays it on {d} through the letter of credit {n}', { d: fmtDay(lc.pay_on), n: lc.number ?? '' })} <Link href={`/app/financing/letters?id=${lc.letter_id}`} className="hover:underline">→</Link></p> : <details className="mt-1"><summary className="cursor-pointer select-none text-[12px] text-gold">{tx('Record payment')}</summary>
                  <form action={addPayment} className="mt-2 grid grid-cols-2 items-end gap-2 rounded-lg border border-border bg-canvas p-2.5 sm:grid-cols-[150px_160px_minmax(0,1fr)_auto]">
                    <label className="text-[11px] text-muted">{tx('Date')}<DateField name="paid_on" max={today} defaultValue={today} /></label>
                    <label className="text-[11px] text-muted">{tx('Amount')}<input name="amount" required inputMode="decimal" defaultValue={numberInput(r.open_amount)} className="input text-end" /></label>
                    {tills.length > 0 && <label className="text-[11px] text-muted max-sm:col-span-2">{tx('From which account')}<select name="cash_account_id" className="input" defaultValue={tillFor(tills, r.currency)?.id}>{tills.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.currency}</option>)}</select></label>}
                    <button className="btn-ghost max-sm:col-span-2">{tx('Save payment')}</button><input type="hidden" name={r.kind === 'invoice' ? 'invoice_id' : 'hakedis_id'} value={r.id} />
                  </form>
                  <div className="mt-2"><PayDocs docs={docs.of(r.vendor_id, r.project_id)} vendorId={r.vendor_id} error={docs.error} /></div>
                </details>}
              </li>); })}</ul> : <Empty title={view === 'now' ? tx('Nothing is due this week') : view === 'held' ? tx('No payment is on hold') : tx('No later payment')} />}
          </div>
          {rows.some((r) => r.kind === 'hakedis') && <p className="text-[12px] text-muted">{tx('Subcontractors are expected {n} days after the end of the period, as the last ones were paid.', { n: usual })}</p>}
          <Section title={tx('Owed to each firm')} n={owed.length} pad={false}>
            <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">{owed.map((o) => <li key={o.who + o.cur} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b border-border/60 px-4 py-2 text-[13px]"><span className="truncate">{o.who}</span><b className="font-medium tabular-nums">{money(o.a)} {o.cur}</b></li>)}</ul>
          </Section>
        </>}
      </div>
    </div>
  );
}
