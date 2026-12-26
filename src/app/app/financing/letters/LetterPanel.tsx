import type { ReactNode } from 'react';
import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { Bar, Field, Pill, Props, Select, SidePanel, Stepper, type Step } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import type { loadProjects } from '@/lib/design-server';
import { LETTER_STEP, type Bank, type Draw, type Letter, type letterStep } from '@/lib/financing';
import { loadFnTills } from '@/lib/financing-server';
import { amountInput, fmtDay, fmtMoney } from '@/lib/format';
import { tx } from '@/lib/tx';
import { closeLetter, dropDraw, payDraw, saveDraw, undoDraw } from '../actions';
import { money, Until } from '../parts';
import LetterForm, { type OrderPick } from './LetterForm';

export type Order = { id: string; number: string; title: string | null; delivery_date: string | null };

/** One letter of credit: its days in a row, the documents that reached the bank, and what the bank takes for them. */
export default async function LetterPanel({ s, c, st, draws, bank, banks, vendor, order, orders, projects, rights, today, doing, draw, close, at }: { s: SupabaseClient; c: Letter; st: ReturnType<typeof letterStep>; draws: Draw[]; bank: string; banks: Bank[]; vendor: string | null; order: Order | null; orders: OrderPick[]; projects: Awaited<ReturnType<typeof loadProjects>>; rights: Set<string>; today: string; doing?: string; draw?: string; close: string; at: (doing?: string, draw?: string) => string }) {
  const change = rights.has('financing.letters.change'), pays = rights.has('financing.payments.change'), open = c.status === 'open', one = draws.find((d) => d.id === draw) ?? null, forming = ['docs', 'pay', 'edit'].includes(doing ?? '');
  const ids = draws.map((d) => d.invoice_id).filter(Boolean) as string[], [tills, bills, linked] = await Promise.all([pays && doing === 'pay' ? loadFnTills(s) : [],
    change && doing === 'docs' && c.vendor_id ? s.from('invoices').select('id, invoice_no, invoice_date, net_amount, vat_amount').eq('vendor_id', c.vendor_id).eq('currency', c.currency).in('status', ['received', 'matched', 'approved']).order('invoice_date', { ascending: false }).order('id').limit(100).then((r) => (r.data ?? []) as any[]) : [],
    ids.length ? s.from('invoices').select('id, invoice_no').in('id', ids).then((r) => (r.data ?? []) as { id: string; invoice_no: string }[]) : []]);
  const H = ({ id, k }: { id?: string; k?: string }) => <><input type="hidden" name="id" value={c.id} />{id && <input type="hidden" name="draw" value={id} />}<input type="hidden" name="back" value={at(k)} /></>;
  const tab = (k: string, label: string, main?: boolean) => <Link href={at(doing === k ? undefined : k)} scroll={false} aria-current={doing === k ? 'true' : undefined} className={main && !forming ? 'btn-gold' : `btn-ghost ${doing === k ? '!bg-gold/15' : ''}`}>{label}</Link>;
  const shipped = draws.length > 0, late = !!c.ship_by && c.ship_by < today && !shipped, paid = draws.length > 0 && draws.every((d) => d.paid_on);
  const steps: Step[] = [{ label: tx('Opened on'), sub: c.opened_on ? fmtDay(c.opened_on) : tx('not yet'), state: c.opened_on && c.status !== 'asked' ? 'done' : 'current' }, { label: tx('Last day of shipment'), sub: fmtDay(c.ship_by) || '—', state: shipped ? 'done' : late ? 'bad' : open ? 'current' : 'todo' },
    { label: tx('Documents at the bank'), sub: shipped ? fmtDay(draws[0].docs_on) : c.valid_until ? tx('until {d}', { d: fmtDay([c.valid_until, c.ship_by ? addDays(c.ship_by, c.present_days) : c.valid_until].sort()[0]) }) : '—', state: shipped ? 'done' : 'todo' }, { label: tx('Payment'), sub: draws.find((d) => !d.paid_on) ? fmtDay(draws.find((d) => !d.paid_on)!.pay_on) : paid ? fmtDay(draws[draws.length - 1].paid_on) : c.pay_days ? tx('{n} days after the documents', { n: c.pay_days }) : tx('at sight'), state: paid ? 'done' : shipped ? 'current' : 'todo' }];
  return (
    <SidePanel wide title={c.number ?? tx('Letter of credit')} sub={[bank, vendor].filter(Boolean).join(' · ')} close={close}>
      <div className="space-y-5">
        {late && open && <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-[13px]">{tx('The last day of shipment was {n} days ago and no documents have reached the bank. Without an extension the bank refuses them.', { n: dayDiff(c.ship_by!, today) })}</p>}
        <div className="overflow-x-auto"><Stepper steps={steps} /></div>
        <div><div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 text-[13px]"><span className="tabular-nums">{tx('{a} of {b} used', { a: money(c.amount - st.left, c.currency), b: money(c.amount, c.currency) })}</span><span className="flex flex-wrap items-center gap-2 text-muted">{LETTER_STEP[st.step]}{st.on && <Until on={st.on} today={today} soon={21} />}</span></div><Bar h={10} value={c.amount - st.left} max={c.amount} tone="ok" /></div>

        {change && c.status !== 'cancelled' && <nav className="flex flex-wrap gap-2" aria-label={tx('What to do')}>{open && st.left > 0.5 && tab('docs', tx('Documents reached the bank'), !draws.some((d) => !d.paid_on))}{tab('edit', tx('Edit'))}
          {open && !draws.some((d) => !d.paid_on) && <form action={closeLetter}><H /><input type="hidden" name="status" value="closed" /><ConfirmButton className="btn-ghost" title={tx('Close this letter of credit?')} message={st.left > 0.5 ? tx('{a} was not used and becomes free in the limit of the bank.', { a: money(st.left, c.currency) }) : tx('It leaves the list of open ones.')} confirmLabel={tx('Close it')}>{tx('Close it')}</ConfirmButton></form>}
          {c.status === 'closed' && <form action={closeLetter}><H /><input type="hidden" name="status" value="open" /><button className="btn-ghost">{tx('Open it again')}</button></form>}</nav>}

        {doing === 'edit' && change && <div className="rounded-xl border border-border p-3"><LetterForm c={c} banks={banks} projects={projects.live} orders={orders} today={today} /></div>}
        {doing === 'docs' && change && open && <form action={saveDraw} key={one?.id ?? 'new'} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3 sm:grid-cols-2"><H id={one?.id} />
          <Field label={tx('Reached the bank on')} required><DateField name="on" required max={today} defaultValue={one?.docs_on ?? today} /></Field><Field label={tx('Amount ({c})', { c: c.currency })} required><input name="amount" required inputMode="decimal" defaultValue={amountInput(one?.amount ?? st.left)} className="input tabular-nums" /></Field>
          <Field label={tx('The bank takes the money on')} hint={c.pay_days ? tx('Empty: {n} days after the documents', { n: c.pay_days }) : tx('Empty: a week later, the bank has five working days to look at them')}><DateField name="pay_on" defaultValue={one?.pay_on ?? ''} /></Field>
          <Field label={tx('Invoice of the supplier')} hint={tx('It is closed when the bank has paid')}><Select name="invoice_id" defaultValue={one?.invoice_id ?? ''} className="input"><option value="">{tx('Not entered yet')}</option>{one?.invoice_id && !bills.some((i) => i.id === one.invoice_id) && <option value={one.invoice_id}>{linked.find((i) => i.id === one.invoice_id)?.invoice_no ?? ''}</option>}{bills.map((i) => <option key={i.id} value={i.id}>{`${i.invoice_no} · ${fmtDay(i.invoice_date)} · ${fmtMoney(Number(i.net_amount) + Number(i.vat_amount))}`}</option>)}</Select></Field>
          <Field label={tx('What the bank found wrong')} wide hint={tx('Empty when the documents are in order')}><input name="remark" maxLength={500} defaultValue={one?.remark ?? ''} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>}
        {doing === 'pay' && pays && one && !one.paid_on && <form action={payDraw} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3 sm:grid-cols-2"><H id={one.id} />
          <p className="text-[13px] sm:col-span-2">{one.invoice_id ? tx('{a} is entered as the payment of invoice {n}.', { a: money(one.amount, c.currency), n: linked.find((i) => i.id === one.invoice_id)?.invoice_no ?? '' }) : tx('{a} is entered on the account of the supplier, because no invoice is linked yet.', { a: money(one.amount, c.currency) })}</p>
          <Field label={tx('Paid on')} required><DateField name="on" required max={today} defaultValue={one.pay_on < today ? one.pay_on : today} /></Field><Field label={tx('From which account')} required><select name="account" required defaultValue={tills.find((t) => t.currency === c.currency)?.id ?? ''} className="input"><option value="">{tx('Choose')}</option>{tills.filter((t) => t.currency === c.currency).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field><button className="btn-gold sm:col-span-2">{tx('Enter the payment')}</button></form>}

        <div><p className="mb-2 text-[13px] font-semibold">{tx('Documents that reached the bank')}</p>
          {draws.length ? <ul className="divide-y divide-border/60 text-[13px]">{draws.map((d) => <li key={d.id} className="space-y-1.5 py-2.5"><div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><span><span className="tabular-nums text-muted">{fmtDay(d.docs_on)}</span> · <b className="font-medium tabular-nums">{money(d.amount, c.currency)}</b>{d.invoice_id && <span className="text-muted"> · {linked.find((i) => i.id === d.invoice_id)?.invoice_no}</span>}</span>
              {d.paid_on ? <Pill tone="ok">{tx('Paid on {d}', { d: fmtDay(d.paid_on) })}</Pill> : <Until on={d.pay_on} today={today} soon={7} />}</div>
            {d.remark && <p className="text-[12px] text-warn">{d.remark}</p>}
            <div className="flex flex-wrap items-center gap-3">{!d.paid_on && pays && <Link href={at('pay', d.id)} scroll={false} className="text-[12px] text-gold hover:underline">{tx('The bank has taken the money')}</Link>}{!d.paid_on && change && open && <Link href={at('docs', d.id)} scroll={false} className="text-[12px] text-gold hover:underline">{tx('Edit')}</Link>}
              {!d.paid_on && change && <form action={dropDraw}><H id={d.id} /><DeleteButton className="text-[12px] text-muted hover:text-danger" what={money(d.amount, c.currency)} /></form>}
              {d.paid_on && pays && <form action={undoDraw}><H id={d.id} /><ConfirmButton className="text-[12px] text-gold hover:underline" title={tx('Take this payment back?')} message={tx('Its entry in the books is reversed and the payment is open again.')} confirmLabel={tx('Take it back')}>{tx('Take it back')}</ConfirmButton></form>}</div></li>)}</ul> : <p className="text-[13px] text-muted">{tx('None yet.')}</p>}</div>

        <Props rows={[[tx('Order'), order ? <Link key="o" href={`/app/orders/${order.id}`} className="text-gold hover:underline">{order.number}</Link> : '—'], ...(order?.delivery_date ? [[tx('Delivery by the order'), c.ship_by && c.ship_by > order.delivery_date && !shipped ? <span key="d">{fmtDay(order.delivery_date)} <span className="text-warn">· {tx('the letter lets the goods leave after this day')}</span></span> : fmtDay(order.delivery_date)] as [string, ReactNode]] : []), [tx('Goods ordered'), c.goods ?? '—'], [tx('Project'), projects.of(c.project_id)?.name ?? tx('Whole company')], [tx('Ends on'), fmtDay(c.valid_until) || '—'], [tx('Days to present the documents'), String(c.present_days)], [tx('Paid after'), c.pay_days ? tx('{n} days', { n: c.pay_days }) : tx('at sight')], ...(c.over_pct ? [[tx('Tolerance, %'), String(c.over_pct)] as [string, string]] : []), ...(c.note ? [[tx('Note'), c.note] as [string, string]] : [])]} />
        {c.papers && <div><p className="mb-2 text-[13px] font-semibold">{tx('Documents the bank asks for')}</p><ul className="list-disc space-y-0.5 ps-5 text-[13px]">{c.papers.split('\n').filter((x) => x.trim()).map((x) => <li key={x}>{x}</li>)}</ul><p className="mt-1.5 text-[12px] text-muted">{tx('Name, amount, weight and port have to read the same on every one of them, letter by letter.')}</p></div>}
        <div><p className="mb-2 text-[13px] font-semibold">{tx('Files')}</p><Files supabase={s} type="fn_letter" id={c.id} back={at()} can={change} /></div>
      </div>
    </SidePanel>);
}
