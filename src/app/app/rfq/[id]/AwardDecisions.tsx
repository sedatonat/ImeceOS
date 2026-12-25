import type { SupabaseClient } from '@supabase/supabase-js';
import { Pill } from '@/components/ui';
import { fmtNum, pctText } from '@/lib/format';
import { saveAwardDecisions } from '../actions';
import { tx, L } from '@/lib/tx';

export const OUTCOME = L<[string, string][]>([['selected', 'Selected'], ['not_selected', 'Not selected'], ['eliminated', 'Eliminated']]);
export const REASON = L<[string, string][]>([
  ['lowest_compliant', 'Lowest compliant quote'], ['best_value', 'Best value (weighted score)'], ['delivery', 'Delivery time'], ['technical', 'Technical superiority'],
  ['client_nominated', 'Client nominated'], ['sole_source', 'Sole source'], ['higher_price', 'Higher price'], ['tech_rejected', 'Technically rejected'],
  ['late_or_incomplete', 'Late or incomplete quote'], ['declined', 'Declined to quote'], ['other', 'Other'],
]);

type Bidder = { vendor_id: string; name: string; tech_result: string | null; status: string; rank: number | null; diffPct: number | null; awarded: boolean };

/**
 * Award decision record (W3-03, 0092): one row per bidder with outcome, reason code and reason. Suggested values:
 * awarded → selected (rank 1 → lowest compliant quote; otherwise the reason must be written), technically rejected →
 * eliminated, others → not selected (higher price). A vendor with a live order is locked.
 */
export default async function AwardDecisions({ supabase, rfqId, bidders }: { supabase: SupabaseClient; rfqId: string; bidders: Bidder[] }) {
  const [{ data: dec }, { data: pos }] = await Promise.all([
    supabase.from('rfq_award_decisions').select('*').eq('rfq_id', rfqId),
    supabase.from('po').select('number, vendor_id, status').eq('rfq_id', rfqId).not('status', 'in', '(cancelled,declined)').order('number'),
  ]);
  const D = new Map((dec ?? []).map((d: any) => [d.vendor_id, d]));
  const P = new Map<string, string>();
  for (const p of (pos ?? []) as any[]) P.set(p.vendor_id, [P.get(p.vendor_id), p.number].filter(Boolean).join(', '));
  const label = (k: string) => REASON.find(([x]) => x === k)?.[1] ?? '';
  const suggest = (b: Bidder) => {
    if (b.awarded) return { o: 'selected', c: b.rank === 1 ? 'lowest_compliant' : 'best_value', t: b.rank === 1 ? label('lowest_compliant') : '' };
    if (b.tech_result === 'rejected') return { o: 'eliminated', c: 'tech_rejected', t: label('tech_rejected') };
    if (b.status === 'declined') return { o: 'eliminated', c: 'declined', t: label('declined') };
    return { o: 'not_selected', c: 'higher_price', t: label('higher_price') };
  };
  const missing = bidders.filter((b) => b.awarded && D.get(b.vendor_id)?.outcome !== 'selected');
  return (
    <form action={saveAwardDecisions} className="card overflow-x-auto p-4">
      <input type="hidden" name="rfq_id" value={rfqId} />
      <div className="flex flex-wrap items-center gap-2"><p className="kicker flex-1">{tx('Award decision')}</p>{missing.length > 0 && <Pill tone="warn">{tx('Record the decision before creating the PO')}</Pill>}</div>
      <table className="tbl mt-2"><thead><tr><th>{tx('Vendor')}</th><th className="text-end">{tx('Rank')}</th><th>{tx('Outcome')}</th><th>{tx('Reason code')}</th><th>{tx('Reason')}</th></tr></thead>
        <tbody>{bidders.map((b) => {
          const d: any = D.get(b.vendor_id), s = suggest(b), po = P.get(b.vendor_id);
          const needReason = (d?.outcome ?? s.o) === 'selected' && b.rank !== 1;
          return (
            <tr key={b.vendor_id}>
              <td>{b.name}<input type="hidden" name="vendor_id" value={b.vendor_id} /><input type="hidden" name={'rank_' + b.vendor_id} value={b.rank ?? ''} />{po && <span className="ms-2"><Pill tone="muted">{tx('Locked: order {a} is open', { a: po })}</Pill></span>}</td>
              <td className="text-end tabular-nums">{b.rank ?? '—'}{b.diffPct ? <span className="block text-[11px] text-muted">+{pctText(fmtNum(b.diffPct, 1))}</span> : null}</td>
              <td><select name={'o_' + b.vendor_id} defaultValue={d?.outcome ?? s.o} disabled={!!po} className="input !py-1">{OUTCOME.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              <td><select name={'c_' + b.vendor_id} defaultValue={d?.reason_code ?? s.c} disabled={!!po} className="input !py-1">{REASON.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              <td><input name={'t_' + b.vendor_id} defaultValue={d?.reason_text ?? s.t} disabled={!!po} placeholder={needReason ? tx('A reason is required for an award to a quote that is not the lowest') : ''} className={`input !py-1 ${needReason && !d ? 'border-warn' : ''}`} /></td>
            </tr>);
        })}</tbody></table>
      {!bidders.length && <p className="mt-2 text-sm text-muted">{tx('No one has quoted.')}</p>}
      <p className="mt-2 text-[11px] text-muted">{tx('Rank = total in TRY among technically acceptable quotes. An award to a quote that is not the lowest needs a written reason. After the PO is created the decision and the award are locked.')}</p>
      {bidders.length > 0 && <button className="btn-gold mt-2">{tx('Save decision')}</button>}
    </form>
  );
}
