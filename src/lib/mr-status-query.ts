import type { SupabaseClient } from '@supabase/supabase-js';
import { OPEN_STAGES } from './mr-stage';

export type MrStatusFilter = { durum?: string; q?: string; p?: string; buyer?: string; crit?: string };
export const MR_STATUS_COLS = 'mr_line_id, mr_id, job_no, mr_number, mr_status, item_no, description, stock_code, qty, unit, buyer, buyer_name, ros_date, urgency, rfq_number, rfq_status, po_id, po_number, po_status, vendor_name, ordered_qty, promised_date, shipment_number, shipment_status, received_qty, qc_hold_qty, issued_qty, balance_qty, days_to_ros, stage';

/** Filtered query on v_mr_line_status (0098), shared by the screen and the CSV export. `durum`: 'open' (default), a stage key or 'all'. */
export function mrStatusQuery(s: SupabaseClient, f: MrStatusFilter) {
  let q = s.from('v_mr_line_status').select(MR_STATUS_COLS);
  const cur = f.durum ?? 'open';
  if (cur === 'open') q = q.in('stage', OPEN_STAGES); else if (cur !== 'all') q = q.eq('stage', cur);
  if (f.p) q = q.eq('job_no', f.p);
  if (f.buyer) q = q.eq('buyer', f.buyer);
  if (f.crit === '1') q = q.neq('urgency', 'normal');
  const term = (f.q ?? '').trim().replace(/[,()%*]/g, ' ');
  if (term) q = q.or(`description.ilike.%${term}%,mr_number.ilike.%${term}%,po_number.ilike.%${term}%,stock_code.ilike.%${term}%,vendor_name.ilike.%${term}%`);
  return q.order('ros_date', { ascending: true, nullsFirst: false }).order('mr_number').order('item_no');
}
