import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { tx } from '@/lib/tx';

/** Top strip of the purchasing report: MR items without a buyer, without RFQ, urgent requisitions, open RFQs, POs awaiting receipt, ROS risk, minimum stock, open UOS&D. */
export default async function KpiStrip({ supabase }: { supabase: SupabaseClient }) {
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: ml }, { count: urgent }, { count: rfq }, { data: pl }, { count: uosd }, { count: mrrWait }] = await Promise.all([
    supabase.from('v_mr_lines').select('buyer_name, rfq_qty, ordered_qty, qty, mr_status, deleted').eq('mr_status', 'approved').eq('deleted', false),
    supabase.from('mr').select('id', { count: 'exact', head: true }).neq('urgency', 'normal').in('status', ['draft', 'waiting', 'approved']),
    supabase.from('rfq_r').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    supabase.from('v_po_lines').select('po_id, qty, received_qty, ros_date').eq('po_status', 'approved').eq('deleted', false),
    supabase.from('uosd').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    supabase.from('stock_docs').select('id', { count: 'exact', head: true }).eq('status', 'waiting'),
  ]);
  const open = (ml ?? []).filter((l) => Number(l.ordered_qty) < Number(l.qty));
  const pend = (pl ?? []).filter((l) => Number(l.received_qty) < Number(l.qty));
  const tiles: [string, number, string, boolean][] = [
    [tx('MR items without a buyer'), open.filter((l) => !l.buyer_name).length, '/app/requisitions/items?f_mr_status=approved', true],
    [tx('Items with no RFQ and no order'), open.filter((l) => !Number(l.rfq_qty)).length, '/app/reports?r=mr-posuz', true],
    [tx('Urgent / critical requisitions'), urgent ?? 0, '/app/requisitions?f_urgency=urgent', true],
    [tx('Open RFQ count'), rfq ?? 0, '/app/rfq?f_status=open', false],
    [tx('POs awaiting receipt'), new Set(pend.map((l) => l.po_id)).size, '/app/expediting', false],
    [tx('Items past ROS'), pend.filter((l) => l.ros_date && l.ros_date < today).length, '/app/expediting?risk=high', true],
    [tx('Receipts awaiting MRR approval'), mrrWait ?? 0, '/app/warehouse/belgeler?tur=receipt', false],
    [tx('Open UOS&D'), uosd ?? 0, '/app/warehouse/uosd', true],
  ];
  return (
    <div className="grid grid-cols-2 gap-2 px-6 pt-4 sm:grid-cols-4 xl:grid-cols-8">
      {tiles.map(([l, v, h, bad]) => (
        <Link key={l} href={h} className={`card p-3 hover:border-layer/60 ${bad && v > 0 ? '!border-warn/25 !bg-warn/10' : ''}`}>
          <p className={`text-2xl font-semibold ${bad && v > 0 ? 'text-warn' : ''}`}>{v}</p>
          <p className="text-[11px] text-muted">{l}</p>
        </Link>
      ))}
    </div>
  );
}
