import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { csvResponse } from '@/lib/csv';
import { mrStatusQuery } from '@/lib/mr-status-query';
import { stageLabel } from '@/lib/mr-stage';
import { tx } from '@/lib/tx';

/** CSV of the MR line status list (same filters as the screen, up to 20,000 rows). */
export async function GET(req: NextRequest) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse(tx('Sign-in required'), { status: 401 });
  const sp = req.nextUrl.searchParams;
  const { data, error } = await mrStatusQuery(s, { durum: sp.get('durum') ?? undefined, q: sp.get('q') ?? undefined, p: sp.get('p') ?? undefined, buyer: sp.get('buyer') ?? undefined, crit: sp.get('crit') ?? undefined }).limit(20000);
  if (error) return new NextResponse(error.message, { status: 500 });
  return csvResponse([[tx('Project'), 'MR', tx('Item'), tx('Stock code'), tx('Description'), tx('Qty'), tx('Unit'), tx('Buyer'), 'ROS', 'RFQ', 'PO', tx('Vendor'), tx('Promised date'), tx('Shipment'), tx('Shipment status'), tx('Received'), tx('QC hold'), tx('Issued'), tx('Balance'), tx('Stage')],
    ...(data ?? []).map((r: any) => [r.job_no, r.mr_number, r.item_no, r.stock_code, r.description, r.qty, r.unit, r.buyer_name, r.ros_date, r.rfq_number, r.po_number, r.vendor_name, r.promised_date, r.shipment_number, r.shipment_status, r.received_qty, r.qc_hold_qty, r.issued_qty, r.balance_qty, stageLabel(r.stage)])], 'mr-status');
}
