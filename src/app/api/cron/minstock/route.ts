import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { minStockPlan } from '@/lib/minstock';
import { cronAuthorized } from '../auth';
import { tx } from '@/lib/tx';

// Minimum stock (daily): for rules marked "Auto MR" and cost-approved, one draft MR per warehouse is opened
// for items below the reorder point. Stock on the way and already requested is deducted (v_min_stock),
// so the same material is not requested twice. The draft counts as opened by the rule's approver, who sends it to approval.
// Auth: only "Authorization: Bearer <CRON_SECRET>".
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse(tx('Unauthorized'), { status: 401 });
  const s = createAdminClient();
  if (!s) return new NextResponse(tx('SUPABASE_SERVICE_ROLE_KEY missing'), { status: 500 });

  const { data: rules, error } = await s.from('min_stock')
    .select('id, org_id, warehouse_id, stock_code, description, unit, min_qty, reorder_qty, lead_days, daily_usage, policy, cover_days, material_group, approved_by, requested_by')
    .eq('auto_mr', true).eq('status', 'approved');
  if (error) return new NextResponse(error.message, { status: 500 });
  if (!rules?.length) return NextResponse.json({ ok: true, mr: 0 });

  const { data: nums } = await s.from('v_min_stock').select('id, on_hand, on_order, open_req').in('id', rules.map((r) => r.id));
  const byId = new Map((nums ?? []).map((n: any) => [n.id, n]));
  const due = new Map<string, { rule: any; q: number }[]>();
  for (const r of rules) {
    const p = minStockPlan(r, byId.get(r.id) ?? {});
    if (p.state === 'ok' || p.q <= 0) continue;
    due.set(r.warehouse_id, [...(due.get(r.warehouse_id) ?? []), { rule: r, q: p.q }]);
  }

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const out: { warehouse: string; mr?: string; error?: string }[] = [];
  for (const [wid, list] of Array.from(due.entries())) {
    const { data: wh } = await s.from('warehouses').select('org_id, project_id, code').eq('id', wid).maybeSingle();
    const owner = list[0].rule.approved_by ?? list[0].rule.requested_by;
    if (!wh?.project_id || !owner) { out.push({ warehouse: wid, error: tx('the warehouse has no project or the rule has no owner') }); continue; }
    const { data: mr, error: e1 } = await s.from('mr').insert({
      org_id: wh.org_id, project_id: wh.project_id, originator: owner, division: '200', mr_type: 'MR', commodity: 'GEN',
      title: tx('Minimum stock replenishment · {code} · {today}', { code: wh.code, today }), remarks: tx('Opened automatically by the minimum stock scheduled job'), urgency: 'normal',
    }).select('id, number').single();
    if (e1 || !mr) { out.push({ warehouse: wid, error: e1?.message }); continue; }
    const { error: e2 } = await s.from('mr_lines').insert(list.map(({ rule, q }, i) => ({
      org_id: wh.org_id, mr_id: mr.id, item_no: i + 1, description: rule.description, stock_code: rule.stock_code, unit: rule.unit, qty: q,
      material_type: 'consumable', notes: rule.material_group ? tx('Material group: {material_group}', { material_group: rule.material_group }) : null,
    })));
    if (e2) { out.push({ warehouse: wid, mr: mr.number, error: e2.message }); continue; }
    await s.from('min_stock').update({ last_mr_id: mr.id }).in('id', list.map((x) => x.rule.id));
    out.push({ warehouse: wid, mr: mr.number });
  }
  return NextResponse.json({ ok: true, mr: out.filter((o) => o.mr && !o.error).length, out });
}
