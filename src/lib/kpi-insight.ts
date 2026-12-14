import type { SupabaseClient } from '@supabase/supabase-js';
import type { KItem, KRes } from './kpi';
import { avgDays, daysBetween } from './kpi-control';
import { NCR_TARGET_DAYS } from './ncr-ageing';
import { tx } from './tx';

/** Wave 4 KPIs (0098): NCRCLOSE, CARCLOSE (days to close, lower is better) and LATEMR, CANC (shares, lower is better). */
const chunks = <T,>(a: T[], n = 100) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** LATEMR rule (pure): days between the MR approval and the required-on-site date are fewer than lead + approval + inspection time. */
export function mrIsLate(approvedOn: string | null | undefined, ros: string | null | undefined, leadWeeks: number | null | undefined, approvalWeeks: number | null | undefined, inspectionWeeks: number | null | undefined): { late: boolean; have: number; need: number } | null {
  if (!approvedOn || !ros || leadWeeks === null || leadWeeks === undefined) return null;
  const have = daysBetween(approvedOn.slice(0, 10), ros.slice(0, 10));
  if (have === null) return null;
  const need = Math.max(0, Number(leadWeeks)) * 7 + Math.max(0, Number(approvalWeeks ?? 0)) * 7 + Math.max(0, Number(inspectionWeeks ?? 0)) * 7;
  return { late: have < need, have, need };
}

export async function insightKpis(s: SupabaseClient, pid: string, job: string, inP: (d?: string | null) => boolean, rate: (c?: string | null) => number): Promise<Record<string, KRes>> {
  const out: Record<string, KRes> = {};
  const days = (code: string, items: KItem[], avg: number | null): KRes => ({ code, items, den_count: items.length, num_count: items.filter((i) => i.ok).length, den_amount: items.length, num_amount: avg ?? 0, unit: 'days' });
  // Bad-record shares (lower is better): the numerator counts the bad records, like DREV.
  const share = (code: string, items: KItem[]): KRes => { const bad = items.filter((i) => !i.ok).length; return { code, items, den_count: items.length, num_count: bad, den_amount: items.length, num_amount: bad }; };

  // NCRCLOSE: closed NCRs of the project, period = month of closing.
  const { data: ncr, error: e1 } = await s.from('ncr').select('id, number, title, created_at, closed_date, vendors:vendor_id(name)').eq('project_id', pid).not('closed_date', 'is', null).limit(20000);
  if (!e1) {
    const rows = ((ncr ?? []) as any[]).filter((n) => inP(n.closed_date)).map((n) => ({ n, d: daysBetween(String(n.created_at).slice(0, 10), n.closed_date) })).filter((x) => x.d !== null).map((x) => ({ ...x, d: Math.max(0, x.d as number) }));
    out.NCRCLOSE = days('NCRCLOSE', rows.map(({ n, d }) => ({ ref_type: 'ncr', ref_id: n.id, label: n.number, sub: `${n.vendors?.name ?? ''} ${n.title ?? ''}`.trim(), amount: d, ok: d <= NCR_TARGET_DAYS, why: d > NCR_TARGET_DAYS ? tx('{d} days to close (target {t})', { d, t: NCR_TARGET_DAYS }) : undefined, href: `/app/site/ncr/${n.id}` })), avgDays(rows.map((x) => x.d)));
  }
  // CARCLOSE: audit findings (CAR) closed, period = month of closing.
  const { data: car, error: e2 } = await s.from('qc_findings').select('id, number, description, created_at, closed_at').eq('project_id', pid).not('closed_at', 'is', null).limit(20000);
  if (!e2) {
    const rows = ((car ?? []) as any[]).filter((c) => inP(c.closed_at)).map((c) => ({ c, d: daysBetween(String(c.created_at).slice(0, 10), String(c.closed_at).slice(0, 10)) })).filter((x) => x.d !== null).map((x) => ({ ...x, d: Math.max(0, x.d as number) }));
    const avg = avgDays(rows.map((x) => x.d)) ?? 0;
    out.CARCLOSE = days('CARCLOSE', rows.map(({ c, d }) => ({ ref_type: 'car', ref_id: c.id, label: c.number, sub: String(c.description ?? '').slice(0, 80), amount: d, ok: d <= avg, why: d > avg ? tx('{d} days to close', { d }) : undefined, href: '/app/qaqc/audits' })), avg);
  }
  // LATEMR: approved MRs that have a procurement schedule (lead time known), judged on dates only.
  const [{ data: sched, error: e3 }, { data: mrs, error: e4 }] = await Promise.all([
    s.from('proc_schedule').select('mr_id, lead_weeks, approval_weeks, inspection_weeks').not('mr_id', 'is', null).limit(5000),
    s.from('mr').select('id, number, title, ros_date, created_at, status').eq('project_id', pid).eq('status', 'approved').limit(20000),
  ]);
  if (!e3 && !e4) {
    const sc = new Map<string, any>();
    for (const x of (sched ?? []) as any[]) if (!sc.has(x.mr_id) || Number(x.lead_weeks) > Number(sc.get(x.mr_id).lead_weeks)) sc.set(x.mr_id, x);
    const mine = ((mrs ?? []) as any[]).filter((m) => sc.has(m.id));
    const appr = new Map<string, string>();
    for (const part of await Promise.all(chunks(mine.map((m) => m.id)).map((ids) => s.from('mr_approvals').select('mr_id, decided_at').in('mr_id', ids).eq('decision', 'approved')))) {
      for (const a of (part.data ?? []) as any[]) if (a.decided_at && (!appr.has(a.mr_id) || a.decided_at > appr.get(a.mr_id)!)) appr.set(a.mr_id, a.decided_at);
    }
    const items: KItem[] = [];
    for (const m of mine) {
      const on = appr.get(m.id) ?? m.created_at;
      if (!inP(on)) continue;
      const x = sc.get(m.id);
      const r = mrIsLate(on, m.ros_date, x.lead_weeks, x.approval_weeks, x.inspection_weeks);
      if (!r) continue;
      items.push({ ref_type: 'mr', ref_id: m.id, label: m.number, sub: m.title, amount: 1, ok: !r.late, why: r.late ? tx('{have} days to ROS · {need} days needed', { have: r.have, need: r.need }) : undefined, href: `/app/requisitions/${m.id}` });
    }
    out.LATEMR = share('LATEMR', items);
  }
  // CANC: approved / closed / cancelled orders; bad = cancelled, or lost lines after the order was placed.
  const { data: pos, error: e5 } = await s.from('v_po').select('id, number, title, status, vendor_name, net_total, currency, created_at').eq('job_no', job).in('status', ['approved', 'closed', 'cancelled', 'declined']).limit(20000);
  if (!e5) {
    const { data: gone } = await s.from('po_lines_r').select('po_id').eq('deleted', true).limit(20000);
    const lost = new Set(((gone ?? []) as any[]).map((x) => x.po_id));
    const items: KItem[] = ((pos ?? []) as any[]).filter((p) => inP(p.created_at)).map((p) => {
      const cancelled = ['cancelled', 'declined'].includes(p.status); const bad = cancelled || lost.has(p.id);
      return { ref_type: 'po', ref_id: p.id, label: p.number, sub: `${p.vendor_name ?? ''} · ${p.title ?? ''}`, amount: Number(p.net_total ?? 0) * rate(p.currency), ok: !bad, why: bad ? (cancelled ? tx('order cancelled') : tx('lines removed after approval')) : undefined, href: `/app/orders/${p.id}` };
    });
    const R = share('CANC', items);
    R.den_amount = items.reduce((a, i) => a + i.amount, 0); R.num_amount = items.filter((i) => !i.ok).reduce((a, i) => a + i.amount, 0);
    out.CANC = R;
  }
  return out;
}
