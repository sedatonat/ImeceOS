import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Facts, Mine } from '@/lib/decisions';
import { CATEGORY } from '@/lib/expense';
import { fmtDay, fmtMoney, fmtNum, pctText } from '@/lib/format';
import { BIDDING } from '@/lib/grids';
import { tx } from '@/lib/tx';

const links = (list: { id: string; number: string }[] | null | undefined, to: string) => (list ?? []).filter((x) => x.id).map((x, i) => <span key={x.id}>{i > 0 && ', '}<Link href={`${to}/${x.id}`} className="text-gold hover:underline">{x.number}</Link></span>);

/** The facts of the record that need no judgement, as name and value; empty ones are left out. */
export function factRows(f: Facts, m: Mine): [string, ReactNode][] {
  const h = f.head, project = [h.job_no, h.project_name].filter(Boolean).join(' · ') || m.project;
  const rows: [string, ReactNode][] = f.kind === 'po' || f.kind === 'overage' ? [
    [tx('Supplier'), h.vendor], [tx('Project'), project], [tx('Prepared by'), h.sender], [tx('For requisition'), h.mrs?.length ? links(h.mrs, '/app/requisitions') : null],
    [tx('Delivery'), [h.delivery_date && fmtDay(h.delivery_date), h.incoterm].filter(Boolean).join(' · ')],
    [tx('Payment'), [h.advance_pct > 0 && tx('advance {p}', { p: pctText(fmtNum(h.advance_pct)) }), h.retention_pct > 0 && tx('retention {p}', { p: pctText(fmtNum(h.retention_pct)) })].filter(Boolean).join(' · ')],
    [tx('How it was bought'), BIDDING.find(([k]) => k === h.bidding_type)?.[1]], [tx('Revision'), h.rev > 0 ? [h.rev, h.revision_reason].filter(Boolean).join(' · ') : null], [f.kind === 'overage' ? tx('Why more') : tx('Note'), h.remarks],
  ] : f.kind === 'mr' ? [
    [tx('Project'), project], [tx('Requested by'), h.sender], [tx('Needed on'), h.needed_on && fmtDay(h.needed_on)], [tx('Revision'), h.rev > 0 ? h.rev : null], [tx('Note'), h.remarks],
  ] : f.kind === 'receipt' ? [
    [tx('Supplier'), h.vendor], [tx('Order'), h.orders?.length ? links(h.orders, '/app/orders') : null], [tx('Project'), project], [tx('Warehouse'), h.warehouse], [tx('Delivery note'), h.delivery_note_no], [tx('Invoice no'), h.invoice_no], [tx('Truck'), h.truck_no], [tx('Received by'), h.received_by], [tx('Note'), h.remarks],
  ] : f.kind === 'leave' ? [
    [tx('Job'), h.job], [tx('Department'), h.unit], [tx('Project'), project], [tx('Works here since'), h.employed_since && fmtDay(h.employed_since)],
    [tx('Annual leave'), h.earned !== undefined && h.earned !== null ? tx('{a} days earned, {b} used, {c} left', { a: fmtNum(h.earned, 1), b: fmtNum(h.used, 1), c: fmtNum(h.remaining, 1) }) : null], [tx('Also away'), (h.away_names ?? []).join(', ')], [tx('Note'), h.remarks],
  ] : f.kind === 'expense' ? [
    [tx('Spent on'), h.spent_on && fmtDay(h.spent_on)], [tx('Type'), CATEGORY[h.category] ?? h.category], [tx('Project'), project],
  ] : [[tx('Sent by'), h.sender], [tx('Assignee'), h.assignee], [tx('Due'), h.due && fmtDay(h.due)], [tx('Description'), h.remarks && <span className="whitespace-pre-line">{h.remarks}</span>]];
  return rows.filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false);
}

const Num = ({ children, sub }: { children: ReactNode; sub?: ReactNode }) => <td className="num">{children}{sub && <span className="block text-[11.5px] text-muted">{sub}</span>}</td>;

/** The lines that weigh most, each with what the same material cost last time, or what already lies in the warehouse. */
export function FactLines({ f }: { f: Facts }) {
  const over = f.kind === 'overage' ? (f.head.over ?? []) as { description: string; unit: string | null; approved: number; before: number; qty: number; pct: number }[] : [];
  const lines = f.lines, q = (v: number | null | undefined, unit?: string | null) => (v === null || v === undefined ? '—' : `${fmtNum(v)} ${unit ? tx(unit) : ''}`.trim());
  const priced = f.kind === 'po' || f.kind === 'overage' || f.kind === 'mr', compared = priced && lines.some((l) => l.last_price), stock = f.kind === 'mr' && lines.some((l) => (l.free ?? 0) > 0 || (l.coming ?? 0) > 0);
  if (!lines.length && !over.length) return null;
  const more = (f.head.line_count ?? 0) - lines.length;
  return (
    <section className="card min-w-0 overflow-hidden">
      <div className="p-4 pb-3"><h3 className="text-[14px] font-semibold">{over.length ? tx('What is over') : tx('Items')}{f.head.line_count > 1 && !over.length && <span className="ms-1.5 font-normal text-muted">{f.head.line_count}</span>}</h3></div>
      <div className="overflow-x-auto">
        {over.length > 0 ? (
          <table className="tbl"><thead><tr><th>{tx('Description')}</th><th className="num">{tx('Approved in the requisition')}</th><th className="num">{tx('Ordered before')}</th><th className="num">{tx('This order')}</th><th className="num">{tx('Over')}</th></tr></thead>
            <tbody>{over.map((l, i) => <tr key={i}><td className="min-w-[200px]">{l.description}</td><Num>{q(l.approved, l.unit)}</Num><Num>{q(l.before, l.unit)}</Num><Num>{q(l.qty, l.unit)}</Num><td className="num font-semibold text-danger">{pctText(fmtNum(l.pct, 1))}</td></tr>)}</tbody></table>
        ) : f.kind === 'receipt' ? (
          <table className="tbl"><thead><tr><th>{tx('Description')}</th><th className="num">{tx('This receipt')}</th><th className="num">{tx('Received before')}</th><th className="num">{tx('Ordered')}</th></tr></thead>
            <tbody>{lines.map((l, i) => { const o = l.ordered !== null && l.ordered !== undefined && (l.before ?? 0) + l.qty > l.ordered + 1e-9; return <tr key={i}><td className="min-w-[200px]">{l.description}</td><td className={`num ${o ? 'font-semibold text-danger' : ''}`}>{q(l.qty, l.unit)}</td><Num>{q(l.before, l.unit)}</Num><Num>{q(l.ordered, l.unit)}</Num></tr>; })}</tbody></table>
        ) : (
          <table className="tbl"><thead><tr><th>{tx('Description')}</th><th className="num">{tx('Qty')}</th><th className="num">{f.kind === 'mr' ? tx('Estimated price') : tx('Unit price')}</th>{compared && <th className="num">{tx('Last purchase')}</th>}{stock && <th className="num">{tx('Free in the warehouse')}</th>}<th className="num">{tx('Total')}</th></tr></thead>
            <tbody>{lines.map((l, i) => (
              <tr key={i}><td className="min-w-[200px]">{l.description}</td><Num>{q(l.qty, l.unit)}</Num><Num sub={compared && l.pct !== null && l.pct !== undefined && <span className={l.pct > 15 ? 'font-semibold text-danger' : l.pct >= 3 ? 'text-warn' : ''}>{l.pct > 0 ? '+' : l.pct < 0 ? '−' : ''}{pctText(fmtNum(Math.abs(l.pct), 1))}</span>}>{l.price ? `${fmtMoney(l.price)} ${l.currency ?? ''}` : '—'}</Num>
                {compared && <Num sub={l.last_on ? fmtDay(l.last_on) : undefined}><span title={l.last_vendor ?? undefined}>{l.last_price ? `${fmtMoney(l.last_price)} ${l.last_currency ?? ''}` : '—'}</span></Num>}
                {stock && <td className={`num ${(l.free ?? 0) >= l.qty && l.qty > 0 ? 'font-semibold text-warn' : ''}`}>{(l.free ?? 0) > 0 ? q(l.free, l.unit) : '—'}{(l.coming ?? 0) > 0 && <span className="block text-[11.5px] font-normal text-muted">{tx('{q} on order', { q: q(l.coming, l.unit) })}</span>}</td>}
                <Num>{l.total ? fmtMoney(l.total) : '—'}</Num></tr>))}</tbody></table>)}
      </div>
      {(more > 0 || compared) && <p className="px-4 py-3 text-[12px] text-muted">{[more > 0 && !over.length && tx('{n} smaller lines are not shown.', { n: more }), compared && tx('The percentage under the price compares it with the last purchase, in dollars of the day, so that inflation does not count.')].filter(Boolean).join(' ')}</p>}
    </section>
  );
}
