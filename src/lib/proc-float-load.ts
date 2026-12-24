import type { SupabaseClient } from '@supabase/supabase-js';
import { earliest, procFloat, type FloatResult } from './proc-float';
import { todayIst } from './day';

export type PkgFloat = FloatResult & { id: string; package_code: string; title: string; po_id: string | null; po_number: string | null; ros: string | null; buyer: string | null; expeditor: string | null; order_date: string | null; delivered: boolean };

/** Float per procurement package. ROS: package → earliest open PO line → MR. Expected: expeditor forecast → PO delivery date → calculated. */
export async function loadPackageFloats(s: SupabaseClient, today = todayIst()): Promise<PkgFloat[]> {
  const { data: sched } = await s.from('proc_schedule').select('id, package_code, title, mr_id, po_id, lead_weeks, ros_date, approval_weeks, inspection_weeks, expected_delivery, buyer, expeditor').limit(5000);
  const list = (sched ?? []) as any[];
  const poIds = Array.from(new Set(list.map((p) => p.po_id).filter(Boolean)));
  const mrIds = Array.from(new Set(list.map((p) => p.mr_id).filter(Boolean)));
  const [{ data: pos }, { data: lines }, { data: mrs }] = await Promise.all([
    poIds.length ? s.from('po').select('id, number, status, created_at, delivery_date').in('id', poIds) : Promise.resolve({ data: [] as any[] }),
    poIds.length ? s.from('v_po_lines').select('po_id, qty, received_qty, ros_date, deleted').in('po_id', poIds).eq('deleted', false) : Promise.resolve({ data: [] as any[] }),
    mrIds.length ? s.from('mr').select('id, ros_date').in('id', mrIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  return list.map((p) => {
    const po = (pos ?? []).find((x: any) => x.id === p.po_id);
    const ls = (lines ?? []).filter((l: any) => l.po_id === p.po_id);
    const open = ls.filter((l: any) => Number(l.received_qty) < Number(l.qty));
    const delivered = !!po && ls.length > 0 && open.length === 0;
    const ros = p.ros_date ?? earliest(open.map((l: any) => l.ros_date)) ?? (mrs ?? []).find((m: any) => m.id === p.mr_id)?.ros_date ?? null;
    const ordered = po && ['approved', 'closed'].includes(po.status) ? String(po.created_at).slice(0, 10) : null;
    const r = procFloat({ ros, leadWeeks: p.lead_weeks, approvalWeeks: p.approval_weeks, inspectionWeeks: p.inspection_weeks, orderDate: ordered, expectedDelivery: p.expected_delivery ?? po?.delivery_date ?? null, delivered, today });
    return { ...r, id: p.id, package_code: p.package_code, title: p.title, po_id: p.po_id, po_number: po?.number ?? null, ros, buyer: p.buyer, expeditor: p.expeditor, order_date: ordered, delivered };
  });
}
