import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Pill } from '@/components/ui';
import { fmtMoney } from '@/lib/format';
import { quoteRuleCheck, type QuotePolicy } from '@/lib/quote-policy';
import { rateFn } from '@/lib/cost';
import { tx } from '@/lib/tx';

/**
 * Quote rule hint on the order (W3-04, 0093): above the threshold the order goes to approval only with an RFQ and
 * enough quotes, or an approved deviation. Also shows the split-order warning. The database enforces the rule.
 */
export default async function QuoteRuleHint({ supabase, po }: { supabase: SupabaseClient; po: { id: string; org_id: string; project_id: string | null; rfq_id: string | null; bidding_type: string | null; status: string; currency: string | null } }) {
  const { data: pol } = await supabase.rpc('proc_quote_policy_for', { p_org: po.org_id, p_project: po.project_id });
  const policy = (pol?.id ? pol : null) as QuotePolicy | null;
  if (!policy || !policy.active) return null;
  // Net total (VAT excluded) through the price-locked view: a user who cannot see prices gets 0 and no hint.
  const [{ data: lines }, rate, { count }, { data: devs }, { data: split }] = await Promise.all([
    supabase.from('po_lines_r').select('qty, unit_price').eq('po_id', po.id).eq('deleted', false),
    rateFn(supabase),
    po.rfq_id ? supabase.from('rfq_vendors').select('vendor_id', { count: 'exact', head: true }).eq('rfq_id', po.rfq_id).eq('status', 'quoted') : Promise.resolve({ count: 0 } as any),
    supabase.from('proc_deviations').select('id, deviation_type, status').eq('po_id', po.id),
    supabase.from('v_po_split_suspects').select('orders_in_window, total_in_window, currency').eq('po_id', po.id).maybeSingle(),
  ]);
  const net = (lines ?? []).reduce((a: number, l: any) => a + Number(l.qty ?? 0) * Number(l.unit_price ?? 0), 0);
  const to = rate(policy.currency);
  const total = to ? (net * rate(po.currency)) / to : 0;
  const chk = quoteRuleCheck({ total, quotes: count ?? 0, hasRfq: !!po.rfq_id, biddingType: po.bidding_type, policy });
  const covered = chk.need && (devs ?? []).some((d: any) => d.deviation_type === chk.need && d.status === 'approved');
  const pending = chk.need && (devs ?? []).some((d: any) => d.deviation_type === chk.need && d.status === 'pending');
  if (chk.ok && !split) return null;
  return (
    <div className="mt-3 space-y-2 rounded-xl border border-warn/40 bg-warn/5 p-3 text-[12px]">
      {!chk.ok && (
        <p>
          {tx('Above the threshold ({a}): at least {b} quotes are required.', { a: `${fmtMoney(policy.threshold_amount)} ${policy.currency}`, b: policy.min_quotes })}{' '}
          {chk.need === 'no_rfq' ? tx('This order has no RFQ.') : tx('{n} quotes found.', { n: count ?? 0 })}{' '}
          {covered ? <Pill tone="ok">{tx('Approved deviation')}</Pill> : pending ? <Pill tone="warn">{tx('Deviation waiting for approval')}</Pill> : po.status === 'draft' && <Link href={`/app/orders/deviations?po=${po.id}&type=${chk.need}`} className="font-medium text-gold">{tx('Request deviation')} →</Link>}
        </p>
      )}
      {split && <p><Pill tone="warn">{tx('Possible split order')}</Pill>{' '}{tx('{a} orders to this vendor within the window, together {b}.', { a: split.orders_in_window, b: `${fmtMoney(split.total_in_window)} ${split.currency}` })}</p>}
    </div>
  );
}
