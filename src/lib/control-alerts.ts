import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert, ARow } from './alerts';
import { tx } from './tx';
import { MILESTONE_KIND_LABEL, milestoneState, type MilestoneKind } from './milestones';

/** A row may carry a second action (e.g. open a prefilled task); screens that do not know it show only the link. */
export type ActionRow = ARow & { action?: { label: string; href: string } };

const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/** Prefilled "request an update from the vendor" task (opens /app/tasks/new). */
export function vendorUpdateTaskHref(poNumber: string, what: string, owner: string | null | undefined, today: string) {
  const q = new URLSearchParams({ title: tx('Request update from vendor: {po} · {what}', { po: poNumber, what }), records: `PO:${poNumber}`, due: addDays(today, 3) });
  if (owner) q.set('assignee', owner);
  return `/app/tasks/new?${q.toString()}`;
}

/** The acknowledgement field arrived with 0095; orders approved before it never had one, so they are not listed. */
export const ACK_TRACKING_FROM = '2026-12-14';

/** Approved orders without vendor acknowledgement for more than 7 days (0095). Orders with any receipt, and orders
 *  approved before ACK_TRACKING_FROM, are left out. */
export async function unackedPoRows(s: SupabaseClient, today: string, received: Set<string> = new Set()): Promise<ActionRow[]> {
  const { data, error } = await s.from('po_approvals').select('po_id, decided_at, po!inner(id, number, title, status, vendor_ack_at, vendors(name))')
    .eq('decision', 'approved').not('decided_at', 'is', null).gte('decided_at', ACK_TRACKING_FROM).eq('po.status', 'approved').is('po.vendor_ack_at', null).limit(20000);
  if (error) return [];
  const last = new Map<string, any>();
  for (const a of (data ?? []) as any[]) { const p = last.get(a.po_id); if (!p || a.decided_at > p.decided_at) last.set(a.po_id, a); }
  const limit = addDays(today, -7);
  return Array.from(last.values()).filter((a) => a.decided_at.slice(0, 10) < limit && !received.has(a.po_id))
    .sort((a, b) => a.decided_at.localeCompare(b.decided_at))
    .map((a) => ({ label: a.po.number, sub: `${a.po.vendors?.name ?? ''} · ${a.po.title ?? ''}`, href: `/app/orders/${a.po_id}`, when: a.decided_at.slice(0, 10) }));
}

/** Open PO milestones that are late (expected date passed) or expected after the order's earliest open ROS. */
export async function milestoneRows(s: SupabaseClient, today: string, ros: Map<string, string> = new Map()): Promise<ActionRow[]> {
  const { data: ms, error } = await s.from('milestones').select('id, doc_id, title, kind, planned_date, forecast_date, actual_date, owner').eq('doc_type', 'po').is('actual_date', null).limit(5000);
  if (error || !ms?.length) return [];
  const ids = Array.from(new Set((ms as any[]).map((m) => m.doc_id)));
  const pos: any[] = [];
  for (let i = 0; i < ids.length; i += 150) { const { data } = await s.from('po').select('id, number, status').in('id', ids.slice(i, i + 150)); pos.push(...(data ?? [])); }
  const po = new Map(pos.filter((p) => p.status !== 'closed' && p.status !== 'draft').map((p) => [p.id, p]));
  const owners = Array.from(new Set((ms as any[]).map((m) => m.owner).filter(Boolean)));
  const { data: ppl } = owners.length ? await s.from('profiles').select('id, first_name, last_name, email').in('id', owners) : { data: [] as any[] };
  const nm = (id?: string | null) => { const p = (ppl ?? []).find((x: any) => x.id === id); return p ? ([p.first_name, p.last_name].filter(Boolean).join(' ') || p.email) : null; };
  return (ms as any[]).filter((m) => po.has(m.doc_id)).flatMap((m) => {
    const r = ros.get(m.doc_id) ?? null; const st = milestoneState(m, today, r);
    if (st !== 'late' && st !== 'at_risk') return [];
    const p = po.get(m.doc_id); const what = m.kind ? tx(MILESTONE_KIND_LABEL[m.kind as MilestoneKind] ?? m.kind) : m.title;
    const exp = (m.forecast_date || m.planned_date) as string;
    const why = st === 'late' ? tx('expected {d}', { d: exp }) : tx('forecast {f} · ROS {ros}', { f: exp, ros: r });
    return [{ label: p.number, sub: `${what}${m.kind && m.title && m.title !== what ? ` (${m.title})` : ''} · ${why} · ${nm(m.owner) ?? tx('no owner')}`, href: `/app/orders/${m.doc_id}?sekme=kilometre`, when: exp,
      action: { label: tx('Request update from vendor'), href: vendorUpdateTaskHref(p.number, what, m.owner, today) } }];
  });
}

/** Alert centre entries for W3-12 / W3-13. `pol` = approved open PO lines already loaded by the alert centre. */
export async function controlAlerts(s: SupabaseClient, today: string, pol: any[] = []): Promise<Alert[]> {
  const received = new Set<string>(); const ros = new Map<string, string>();
  for (const l of pol) {
    if (Number(l.received_qty) > 0) received.add(l.po_id);
    if (l.ros_date && Number(l.received_qty) < Number(l.qty) && (!ros.has(l.po_id) || l.ros_date < ros.get(l.po_id)!)) ros.set(l.po_id, l.ros_date);
  }
  const [ack, mil] = await Promise.all([unackedPoRows(s, today, received), milestoneRows(s, today, ros)]);
  return [
    { key: 'teyitsiz-siparis', group: tx('Purchasing'), level: 'a', title: tx('Unacknowledged order'), owner: tx('Buyer'), why: tx('Approved more than 7 days ago and the vendor acknowledgement is not recorded.'), rows: ack },
    { key: 'kilometre-gecik', group: tx('Purchasing'), level: 'r', title: tx('Late milestone'), owner: tx('Milestone owner · expeditor'), why: tx('Expected date passed without an actual date, or the forecast is later than ROS.'), rows: mil },
  ];
}
