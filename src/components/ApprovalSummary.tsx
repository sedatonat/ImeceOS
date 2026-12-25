import type { SupabaseClient } from '@supabase/supabase-js';
import { fmtNum } from '@/lib/format';
import { rateFn } from '@/lib/cost';
import { BIDDING, TECH_RESULT } from '@/lib/grids';
import { tx } from '@/lib/tx';

/** At-a-glance summary for the PO approver (commitment authorisation): budget item status, quote comparison, bidding type and reason, pros/cons. No attachment needs opening. */
export default async function ApprovalSummary({ supabase, po, gross }: { supabase: SupabaseClient; po: any; gross: number }) {
  const rate = await rateFn(supabase);
  const [{ data: bl }, { data: other }, { data: rv }] = await Promise.all([
    po.budget_item ? supabase.from('budget_lines').select('original_amount, approved_changes, currency').eq('project_id', po.project_id).eq('budget_item', po.budget_item) : Promise.resolve({ data: [] as any[] }),
    po.budget_item ? supabase.from('v_po').select('id, gross_total, currency, status').eq('job_no', po.job_no).in('status', ['approved', 'closed', 'waiting']) : Promise.resolve({ data: [] as any[] }),
    po.rfq_id ? supabase.from('rfq_vendors_r').select('vendor_id, quote_total, currency, lead_days, payment_terms, tech_result, status, vendors(name)').eq('rfq_id', po.rfq_id) : Promise.resolve({ data: [] as any[] }),
  ]);
  const { data: sameBlio } = po.budget_item ? await supabase.from('po').select('id').eq('budget_item', po.budget_item).eq('project_id', po.project_id) : { data: [] as any[] };
  const ids = new Set((sameBlio ?? []).map((x: any) => x.id));
  const budget = (bl ?? []).reduce((a: number, b: any) => a + (Number(b.original_amount) + Number(b.approved_changes)) * rate(b.currency), 0);
  const committed = (other ?? []).filter((x: any) => ids.has(x.id) && x.id !== po.id).reduce((a: number, x: any) => a + Number(x.gross_total) * rate(x.currency), 0);
  const thisTry = gross * rate(po.currency);
  const after = committed + thisTry;
  // quote_total = Σ quantity × unit price (0053). Withdrawn or technically rejected quotes are not ranked.
  const quotes = (rv ?? []).filter((q: any) => q.quote_total !== null && q.status !== 'declined' && q.tech_result !== 'rejected').map((q: any) => ({ ...q, t: Number(q.quote_total) * rate(q.currency) })).sort((a: any, b: any) => a.t - b.t);
  const mine = quotes.find((q: any) => q.vendor_id === po.vendor_id);
  const rank = mine ? quotes.indexOf(mine) + 1 : null;
  const low = quotes[0];
  const pros: string[] = [], cons: string[] = [];
  if (rank === 1) pros.push(tx('Lowest quote')); else if (rank) cons.push(tx('Quote ranked no. {rank} · +{pct}% over the lowest', { rank, pct: fmtNum(((mine.t - low.t) / low.t) * 100, 1) }));
  if (quotes.length >= 3) pros.push(tx('{n} quotes compared', { n: quotes.length })); else if (po.rfq_id) cons.push(tx('Only {n} quotes', { n: quotes.length }));
  if (!po.rfq_id) cons.push(tx('Not linked to an RFQ'));
  const tech = mine?.tech_result && mine.tech_result !== 'pending' ? tx('Technical evaluation: {result}', { result: TECH_RESULT.find(([k]) => k === mine.tech_result)?.[1] ?? mine.tech_result }) : null;
  if (tech) (mine.tech_result === 'accepted' ? pros : cons).push(tech); else if (po.rfq_id) cons.push(tx('No technical evaluation entered'));
  if (budget && after > budget) cons.push(tx('Budget item exceeded ({pct}%)', { pct: fmtNum((after / budget) * 100, 0) })); else if (budget) pros.push(tx('Within budget item ({pct}%)', { pct: fmtNum((after / budget) * 100, 0) }));
  if (!po.budget_item) cons.push(tx('No budget item selected'));
  return (
    <div className="mt-3 rounded-xl border border-gold/30 bg-gold/5 p-3 text-[12.5px]">
      <p className="kicker text-gold">{tx('Approver summary · commitment authorisation')}</p>
      <dl className="mt-2 grid gap-1">
        {([[tx('This order (TRY)'), fmtNum(thisTry, 0), false], [[tx('Budget item'), po.budget_item].filter(Boolean).join(' '), budget ? fmtNum(budget, 0) : '—', false], [tx('Committed with this order'), fmtNum(after, 0), budget > 0 && after > budget]] as [string, string, boolean][]).map(([k, v, over]) => (
          <div key={k} className="flex items-baseline justify-between gap-3"><dt className="min-w-0 text-muted">{k}</dt><dd className={`shrink-0 text-[15px] tabular-nums ${over ? 'text-danger' : ''}`}>{v}</dd></div>))}
      </dl>
      {quotes.length > 0 && <table className="mt-2 w-full text-[12px]"><thead><tr className="text-[10px] uppercase text-muted"><th className="pe-2 text-start">#</th><th className="text-start">{tx('Bidder')}</th><th className="text-end">{tx('Amount (TRY)')}</th><th className="text-end">{tx('Lead time')}</th></tr></thead>
        <tbody>{quotes.slice(0, 3).map((q: any, i: number) => <tr key={q.vendor_id} className={q.vendor_id === po.vendor_id ? 'text-gold' : ''}><td className="pe-2 align-top">{i + 1}</td><td>{q.vendors?.name}</td><td className="text-end font-mono">{fmtNum(q.t, 0)}</td><td className="text-end">{q.lead_days ? tx('{n} d', { n: q.lead_days }) : '—'}</td></tr>)}</tbody></table>}
      <p className="mt-2"><b>{tx('Procurement method')}:</b> {BIDDING.find(([k]) => k === po.bidding_type)?.[1] ?? '—'}{po.sole_reason ? tx(' · reason: {reason}', { reason: po.sole_reason }) : ''}</p>
      <ul className="mt-1">{cons.map((x) => <li key={x} className="text-danger">− {x}</li>)}{pros.map((x) => <li key={x} className="text-ok">+ {x}</li>)}</ul>
      <p className="mt-1 text-[10px] text-muted">{tx('The second and third quotes are shown only to approvers and users allowed to view RFQs.')}</p>
    </div>
  );
}
