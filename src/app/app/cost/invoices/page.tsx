import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, FilterChips, MatchBadge, Section, StatusPill } from '@/components/ui';
import { Search } from 'lucide-react';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtMoney } from '@/lib/format';
import { createInvoice } from '../actions';
import MoreRows from '@/components/MoreRows';
import { findWords } from '@/lib/find-words';
import { firstRows } from '@/lib/first-rows';
import { tx, L } from '@/lib/tx';
import { todayIst } from '@/lib/day';

const INV_ST: Record<string, [string, string]> = L({ received: ['Received', 'text-muted'], matched: ['Matched', 'text-ok'], exception: ['Exception', 'text-danger'], approved: ['Approved', 'text-gold'], paid: ['Paid', 'text-ok'] });

type SP = { all?: string; s?: string; q?: string; po?: string; new?: string };
const LIMIT = 500;

/** Vendor invoices: the list is the page; the form for a new one opens with its button or from an order (?po=). */
export default async function Faturalar({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive();
  const adding = sp.new === '1' || !!sp.po, none = Promise.resolve({ data: [] as any[] });
  let q: any = supabase.from('rb_invoices').select('id, invoice_no, invoice_date, due_date, net_amount, vat_amount, currency, status, vendor_name, po_number').order('invoice_date', { ascending: false }).order('id').limit(LIMIT);
  if (sp.s && INV_ST[sp.s]) q = q.eq('status', sp.s);
  q = findWords(q, sp.q, ['invoice_no', 'vendor_name', 'po_number']);
  const [{ data: rows, error }, { data: pos }, { data: open }] = await Promise.all([q,
    adding ? supabase.from('v_po').select('id, number, vendor_name').eq('status', 'approved').order('number') : none,
    adding ? supabase.from('v_match').select('po_id, received_qty, invoiced_qty').gt('received_qty', 0) : none]);
  // Goods are here and nobody has entered their invoice: these stand first in the list of orders.
  const due = new Set((open ?? []).filter((x) => Number(x.received_qty) > Number(x.invoiced_qty)).map((x) => x.po_id));
  const lists: [string, any[]][] = [[tx('Goods are here, the invoice is not'), (pos ?? []).filter((p) => due.has(p.id))], [tx('Other approved orders'), (pos ?? []).filter((p) => !due.has(p.id))]];
  const today = todayIst();
  const href = (patch: Partial<SP>) => `/app/cost/invoices?${new URLSearchParams(Object.entries({ s: sp.s, q: sp.q, ...patch }).filter(([, v]) => v) as [string, string][])}`;
  return (
    <div>
      <PageHead title={tx('Vendor invoices')} kicker={tx('3-way match: order price × goods receipt × invoice · exception handling · approval · payment')}>
        {!adding && <Link href={href({ new: '1' })} className="btn-gold">{tx('Record invoice')}</Link>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        {adding && (
          <Section title={tx('Record invoice')} action={<Link href={href({})} className="text-[12px] text-muted hover:text-ink">{tx('Close')}</Link>}>
            <form action={createInvoice} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
              <Field label={tx('Order')} required wide><select name="po_id" required defaultValue={(pos ?? []).some((p) => p.id === sp.po) ? sp.po : due.size === 1 ? Array.from(due)[0] : ''} key={sp.po} className="input"><option value="">{tx('Select an approved order…')}</option>
                {lists.map(([l, list]) => list.length > 0 && <optgroup key={l} label={l}>{list.map((p) => <option key={p.id} value={p.id}>{p.number} · {p.vendor_name}</option>)}</optgroup>)}</select></Field>
              <Field label={tx('Invoice no.')} required><input name="invoice_no" required className="input" /></Field>
              <Field label={tx('Invoice date')} required><DateField name="invoice_date" required defaultValue={today} /></Field>
              <Field label={tx('Due date')} hint={tx('Left empty, it follows the supplier\'s days of credit.')}><DateField name="due_date" /></Field>
              <Field label={tx('Note')} wide><input name="notes" className="input" /></Field>
              <div><button className="btn-gold">{tx('Save and match')}</button></div>
              <p className="text-[12px] text-muted sm:col-span-2 lg:col-span-4">{tx('Lines are proposed from the quantity received but not yet invoiced, at the order price. If the quantity exceeds what was received or the price deviates by more than 1%, the invoice becomes “Exception”.')}</p>
            </form>
          </Section>)}
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex w-full items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm">
            {sp.s && <input type="hidden" name="s" value={sp.s} />}
            <Search size={15} className="text-muted" /><input name="q" defaultValue={sp.q ?? ''} placeholder={tx('Search invoice, vendor or order')} className="w-full bg-transparent py-2 text-sm outline-none" />
          </form>
          <div className="flex flex-wrap gap-1.5">{[['', tx('All')], ...Object.entries(INV_ST).map(([k, [l]]) => [k, l])].map(([k, l]) => <Link key={k} href={href({ s: k || undefined })} className={`rounded-lg border px-3 py-1 text-[12px] ${(sp.s ?? '') === k ? 'border-gold text-gold' : 'border-border text-muted'}`}>{l}</Link>)}</div>
        </div>
        <FilterChips chips={sp.q ? [{ label: <>{tx('Search:')} <b>{sp.q}</b></>, href: href({ q: undefined }) }] : []} clear="/app/cost/invoices" />
        {error && <p className="text-sm text-danger">{tx('Could not read the list: {message}', { message: error.message })}</p>}
        <section className="card overflow-x-auto">
          <table className="tbl min-w-full"><thead><tr><th>{tx('Invoice')}</th><th>{tx('Vendor')}</th><th>{tx('Order')}</th><th>{tx('Date')}</th><th>{tx('Due date')}</th><th className="text-end">{tx('Net')}</th><th className="text-end">{tx('VAT')}</th><th>{tx('Match')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{firstRows(rows as any[], sp).map((r) => <tr key={r.id}><td><Link href={`/app/cost/invoices/${r.id}`} className="code text-gold">{r.invoice_no}</Link></td><td>{r.vendor_name}</td><td className="code">{r.po_number ?? '—'}</td><td className="whitespace-nowrap">{fmtDay(r.invoice_date)}</td><td className={`whitespace-nowrap ${r.status !== 'paid' && r.due_date && r.due_date < today ? 'text-danger' : ''}`}>{fmtDay(r.due_date)}</td><td className="num">{fmtMoney(r.net_amount)} <span className="text-muted">{r.currency}</span></td><td className="num">{fmtMoney(r.vat_amount)}</td>
              <td>{r.status === 'received' ? <span className="text-[12px] text-muted">{tx('Pending')}</span> : <MatchBadge po={r.po_number ? 'ok' : 'danger'} gr={r.status === 'exception' ? 'danger' : 'ok'} inv={r.status === 'exception' ? 'danger' : 'ok'} />}</td><td><StatusPill s={r.status} label={INV_ST[r.status]?.[0] ?? r.status} /></td></tr>)}</tbody></table><MoreRows of={rows?.length ?? 0} limit={LIMIT} />
          {!rows?.length && <Empty compact title={sp.q || sp.s ? tx('No records match the filter') : tx('No invoices.')} />}
        </section>
      </div>
    </div>
  );
}
