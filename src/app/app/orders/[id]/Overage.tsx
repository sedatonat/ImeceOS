import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApprovalTrail, Pill, Section } from '@/components/ui';
import { fmtDateTime, fmtNum } from '@/lib/format';
import { stepLabel } from '@/lib/overage';
import { dbMessage } from '@/lib/db-message';
import { requestOverage, decideOverage } from '../overage-actions';
import { tx } from '@/lib/tx';

/** Card of an order that exceeds the approved requisition: lines, reason, request and approval trail (0099). */
export default async function Overage({ supabase, po, who }: { supabase: SupabaseClient; po: any; who: (id?: string | null) => string }) {
  const { data: o, error } = await supabase.rpc('po_overage_info', { p_po: po.id });
  if (error) return <p className="rounded-lg border border-warn/40 bg-warn/5 px-3 py-2 text-[13px]">{dbMessage(error.message)}</p>;
  if (!o || (!o.lines.length && !o.request)) return null;
  const open = ['draft', 'declined'].includes(po.status);
  const steps = o.steps as any[];
  const req = o.request;
  const next = steps.find((s) => s.decision === 'waiting');
  const mine = open && next?.mine ? next : null;
  const stale = req && !o.covered && req.status !== 'rejected' && !(req.status === 'pending');
  const canAsk = open && o.preparer && o.enabled && o.level && o.level !== 'none' && !o.covered && req?.status !== 'pending';
  return (
    <Section title={tx('Over the approved requisition')} sub={o.covered ? undefined : tx('The order cannot go to approval until the overage is approved.')}>
      <div className="mb-2">{o.covered ? <Pill tone="ok">{o.deviation ? tx('Approved by procedure deviation') : tx('Overage approved')}</Pill> : req?.status === 'pending' ? <Pill tone="warn">{tx('Waiting for approval')}</Pill> : o.level === 'none' || !o.enabled ? <Pill tone="danger">{tx('Not allowed')}</Pill> : <Pill tone="warn">{tx('Approval needed')}</Pill>}</div>
      {o.lines.length > 0 && <div className="-mx-4 overflow-x-auto"><table className="tbl min-w-full">
        <thead><tr><th>{tx('Item description')}</th><th className="text-end">{tx('Approved qty')}</th><th className="text-end">{tx('Previously ordered')}</th><th className="text-end">{tx('This order')}</th><th className="text-end">{tx('Overage %')}</th></tr></thead>
        <tbody>{(o.lines as any[]).map((l) => (
          <tr key={l.mr_line_id}><td>{l.description}<span className="block font-mono text-[11px] text-muted">{l.mr_number} #{fmtNum(l.item_no, 0)}</span></td>
            <td className="num">{fmtNum(l.approved_qty, 3)} <span className="text-muted">{l.unit}</span></td><td className="num">{fmtNum(l.previous_qty, 3)}</td><td className="num">{fmtNum(l.this_qty, 3)}</td><td className="num font-semibold text-warn">{fmtNum(l.pct, 2)}</td></tr>))}</tbody></table></div>}
      {req && <p className="mt-3 text-[13px]"><b>{tx('Reason:')}</b> {req.reason} <span className="text-[11px] text-muted">· {who(req.requested_by)} · {fmtDateTime(req.created_at)}</span></p>}
      {stale && <p className="mt-1 text-[12px] text-warn">{tx('Quantities rose after this approval; it no longer counts.')}</p>}
      {steps.length > 0 && <ApprovalTrail steps={steps.map((s) => ({ id: s.id, role: stepLabel(s.kind, s.role_name), state: s.decision === 'approved' ? 'ok' : s.decision === 'rejected' ? 'bad' : s.id === next?.id && req.status === 'pending' ? 'cur' : 'todo', who: s.approver ? `${who(s.approver)} · ${fmtDateTime(s.decided_at)}` : undefined, note: s.remarks }))} />}
      {mine && (
        <form action={decideOverage} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="step_id" value={mine.id} />
          <input name="remarks" placeholder={tx('Note (required to reject)')} className="input min-w-0 flex-1" />
          <button name="decision" value="approved" className="btn-gold">{tx('Approve')}</button><button name="decision" value="rejected" className="btn-ghost">{tx('Reject')}</button></form>
      )}
      {canAsk && (
        <form action={requestOverage} className="mt-3 grid gap-2"><input type="hidden" name="po_id" value={po.id} />
          <label className="text-[11px] text-muted">{tx('Reason for the overage *')}<textarea name="reason" required minLength={5} rows={2} className="input mt-1" /></label>
          <div className="flex justify-end"><button className="btn-gold">{o.level === 'preparer' ? tx('Approve overage') : tx('Request quick approval')}</button></div></form>
      )}
      {!o.covered && o.level && <p className="mt-2 text-[11px] text-muted"><Link href="/app/orders/overage-policy" className="hover:text-gold">{tx('Over-quantity rules')} →</Link></p>}
    </Section>
  );
}
