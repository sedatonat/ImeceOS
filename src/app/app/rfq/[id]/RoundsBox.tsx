import type { SupabaseClient } from '@supabase/supabase-js';
import { Pill } from '@/components/ui';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { openRound, confirmFx } from '../tender-actions';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';

const REASONS = ['price_reduction', 'mr_revision', 'clarification', 'bafo', 'other'];
export const reasonLabel = (k: string) => ({ initial: tx('First round'), price_reduction: tx('Price reduction'), mr_revision: tx('Requisition revised'), clarification: tx('Clarification'), bafo: tx('Best and final offer'), other: tx('Other') } as Record<string, string>)[k] ?? k;

/** M118: quote rounds of the RFQ, the MR revision they follow, opening a new round, and the 14-day exchange-rate warning. */
export default async function RoundsBox({ supabase, rfqId, open, names }: { supabase: SupabaseClient; rfqId: string; open: boolean; names: Record<string, string> }) {
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: rounds }, { data: stale }, { data: fx }, { data: can }] = await Promise.all([
    supabase.from('rfq_rounds').select('*').eq('rfq_id', rfqId).order('round_no'),
    supabase.from('v_rfq_mr_rev_stale').select('*').eq('rfq_id', rfqId).maybeSingle(),
    supabase.from('v_rfq_fx_stale').select('*').eq('rfq_id', rfqId).order('quote_date').order('vendor_id').order('currency'),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.rfq.new_round' }),
  ]);
  const canQuote = !!can;
  return (
    <section className="card m-4 space-y-3 p-4 sm:mx-6">
      <div className="flex flex-wrap items-center gap-2"><p className="kicker flex-1">{tx('Quote rounds')}</p>{(rounds ?? []).length > 0 && <Pill tone="info">{tx('Round {a}', { a: Math.max(...(rounds ?? []).map((r: any) => r.round_no)) })}</Pill>}</div>
      {stale && <p className="rounded-lg border border-warn/50 px-3 py-2 text-[12px] text-warn">{tx('The requisition {a} was revised (Rev {b}) after round {c} (Rev {d}). Open a new round so vendors quote the revised lines.', { a: stale.mr_number, b: stale.mr_rev, c: stale.round_no, d: stale.round_mr_rev })}</p>}
      {(fx ?? []).length > 0 && (
        <div className="space-y-1 rounded-lg border border-warn/50 px-3 py-2 text-[12px]">
          <p className="text-warn">{tx('These quotes are older than 14 days and their exchange rate has not been refreshed. Update the rate in the weighted evaluation above, or confirm that it is still valid.')}</p>
          {(fx ?? []).map((x: any) => <form key={x.vendor_id + x.currency} action={confirmFx} className="flex items-center gap-2"><input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="vendor_id" value={x.vendor_id} /><span className="flex-1">{names[x.vendor_id] ?? '—'} · {x.currency} · {tx('{a} days old', { a: x.age_days })}</span><button className="btn-ghost !py-0.5 text-[12px]">{tx('Rate is still valid')}</button></form>)}
        </div>
      )}
      {(rounds ?? []).length > 0 ? (
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>#</th><th>{tx('Reason')}</th><th>{tx('Requisition rev.')}</th><th>{tx('Closing')}</th><th className="text-end">{tx('Carried quotes')}</th><th>{tx('Opened')}</th><th>{tx('Note')}</th></tr></thead>
          <tbody>{(rounds ?? []).map((r: any) => <tr key={r.round_no}><td>{r.round_no}</td><td>{reasonLabel(r.reason_code)}</td><td>{r.mr_rev ?? '—'}</td><td>{r.due_at ? fmtDate(r.due_at) : '—'}</td><td className="text-end tabular-nums">{r.carried_quotes || '—'}</td><td className="text-[11px]">{fmtDateTime(r.opened_at)}</td><td className="text-[12px] text-muted">{r.note}</td></tr>)}</tbody></table></div>
      ) : <p className="text-[12px] text-muted">{tx('No round record for this RFQ (opened before rounds were recorded). Opening a new round starts the record.')}</p>}
      {open && canQuote && (
        <form action={openRound} className="grid gap-2 border-t border-border pt-3 sm:grid-cols-6">
          <input type="hidden" name="rfq_id" value={rfqId} />
          <label className="text-[11px] text-muted sm:col-span-2">{tx('Reason')}<select name="reason" className="input !py-1">{REASONS.map((k) => <option key={k} value={k}>{reasonLabel(k)}</option>)}</select></label>
          <label className="text-[11px] text-muted">{tx('New closing date')}<DateField name="due" className="input !py-1" /></label>
          <label className="text-[11px] text-muted sm:col-span-3">{tx('Note')}<input name="note" className="input !py-1" /></label>
          <label className="flex items-center gap-2 text-[12px] sm:col-span-4"><input type="checkbox" name="reuse" defaultChecked />{tx('Carry the last valid quote of lines that did not change')}</label>
          <button className="btn-ghost sm:col-span-2 sm:w-40">{tx('Open new round')}</button>
        </form>
      )}
    </section>
  );
}
