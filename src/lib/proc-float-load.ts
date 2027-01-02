import type { SupabaseClient } from '@supabase/supabase-js';
import { procFloat, type FloatResult } from './proc-float';
import { istDay, todayIst } from './day';
import { loadPoProgress } from './po-progress';

export type PkgFloat = FloatResult & { id: string; package_code: string; title: string; po_id: string | null; po_number: string | null; ros: string | null; buyer: string | null; expeditor: string | null; order_date: string | null; delivered: boolean };

/** Float per procurement package. ROS: package → earliest open PO line → MR. Expected: expeditor forecast → PO delivery date → calculated. */
export async function loadPackageFloats(s: SupabaseClient, today = todayIst()): Promise<PkgFloat[]> {
  const { data: sched } = await s.from('proc_schedule').select('id, package_code, title, mr_id, po_id, lead_weeks, ros_date, approval_weeks, inspection_weeks, expected_delivery, buyer, expeditor').limit(5000);
  const list = (sched ?? []) as any[];
  const poIds = Array.from(new Set(list.map((p) => p.po_id).filter(Boolean)));
  const mrIds = Array.from(new Set(list.map((p) => p.mr_id).filter(Boolean)));
  const [{ data: pos }, got, { data: mrs }] = await Promise.all([
    poIds.length ? s.from('po').select('id, number, status, created_at, delivery_date').in('id', poIds) : Promise.resolve({ data: [] as any[] }),
    loadPoProgress(s, poIds),
    mrIds.length ? s.from('mr').select('id, ros_date').in('id', mrIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  const orders = new Map(((pos ?? []) as any[]).map((x) => [x.id, x])), asked = new Map(((mrs ?? []) as any[]).map((m) => [m.id, m.ros_date]));
  return list.map((p) => {
    const po = orders.get(p.po_id), g = got.get(p.po_id);
    const delivered = !!po && !!g && g.open === 0;
    const ros = p.ros_date ?? g?.open_ros ?? asked.get(p.mr_id) ?? null;
    const ordered = po && ['approved', 'closed'].includes(po.status) ? istDay(po.created_at) : null;
    const r = procFloat({ ros, leadWeeks: p.lead_weeks, approvalWeeks: p.approval_weeks, inspectionWeeks: p.inspection_weeks, orderDate: ordered, expectedDelivery: p.expected_delivery ?? po?.delivery_date ?? null, delivered, today });
    return { ...r, id: p.id, package_code: p.package_code, title: p.title, po_id: p.po_id, po_number: po?.number ?? null, ros, buyer: p.buyer, expeditor: p.expeditor, order_date: ordered, delivered };
  });
}
