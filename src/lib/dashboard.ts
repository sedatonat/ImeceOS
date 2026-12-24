import type { SupabaseClient } from '@supabase/supabase-js';
import { rateFn, under, hakedisCalc } from './cost';
import { tx } from './tx';
import { fetchAll } from './fetch-all';
import { pmDue } from './equipment';

/** `.in()` filter in pieces, so the address stays short; every row of every piece is read. */
async function inChunks(ids: string[], build: (part: string[]) => any) {
  const parts = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
  return (await Promise.all(parts.map((p) => fetchAll(() => build(p))))).flatMap((r) => r.data);
}

/** Dashboard data: one summary (TRY) compiled in one pass from every module of the project. */
export async function dashboardData(supabase: SupabaseClient, pid: string, job: string) {
  const rate = await rateFn(supabase);
  const today = new Date().toISOString().slice(0, 10);
  const d30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const d14ago = new Date(Date.now() - 13 * 864e5).toISOString().slice(0, 10);
  const q = await Promise.all([
    supabase.from('budget_lines').select('wps_code, original_amount, approved_changes, currency').eq('project_id', pid),            // 0
    supabase.from('v_po_lines').select('po_id, po_number, vendor_name, wps_code, amount, currency, qty, received_qty, ros_date, po_status, deleted').eq('job_no', job).eq('deleted', false), // 1
    supabase.from('invoices').select('id, invoice_no, status, net_amount, vat_amount, currency, due_date, paid_date, vendors(name)').eq('project_id', pid),  // 2
    supabase.from('hakedis').select('id, po_id, period_no, status, period_end, retention_pct, vat_pct, advance_deduction, price_escalation, other_deductions, po!inner(number, currency, job_no, vendors(name))').eq('po.job_no', job), // 3
    null, // 4 · progress payment lines, read below for this project's payments only
    supabase.from('cost_forecasts').select('wps_code, etc_amount, created_at').eq('project_id', pid).order('created_at', { ascending: false }), // 5
    supabase.from('po_payment_plan').select('amount, due_date, po!inner(status, currency, job_no)').eq('po.status', 'approved').eq('po.job_no', job), // 6
    supabase.from('mr').select('id, number, title, status, urgency, created_at').eq('project_id', pid), // 7
    fetchAll(() => supabase.from('v_mr_lines').select('mr_id, qty, ordered_qty, rfq_qty, buyer_name, mr_status, deleted, est_unit_price, currency').eq('deleted', false).eq('job_no', job)), // 8
    supabase.from('rfq_r').select('id, status').eq('project_id', pid), // 9
    supabase.from('po').select('id, number, title, status, created_at, vendors(name)').eq('project_id', pid), // 10
    supabase.from('timesheets').select('work_date, headcount, hours, overtime_hours, vendor_id').eq('project_id', pid).gte('work_date', d14ago), // 11
    supabase.from('eq_assets').select('id, code, class_code, status, hour_meter, eq_classes(grp)').eq('project_id', pid).in('status', ['ASSIGNED', 'BREAKDOWN', 'SERVICE']).order('code'), // 12 · machines on the project
    supabase.from('ncr').select('number, title, severity, status, due_date').eq('project_id', pid), // 13
    supabase.from('qc_inspections').select('id', { count: 'exact', head: true }).eq('project_id', pid).in('status', ['SUBMITTED', 'SCHEDULED', 'INSPECTED', 'AWAIT_WET']), // 14 · inspections not closed yet
    supabase.from('hse_events').select('number, event_type, event_date, lost_days, status').eq('project_id', pid).order('event_date', { ascending: false }), // 15
    supabase.from('work_permits').select('number, permit_type, status, valid_to').eq('project_id', pid).eq('status', 'open'), // 16
    supabase.from('dc_documents').select('id, number, title, cur:dc_revisions!dc_documents_current_rev_fk(purpose, review_code)').eq('project_id', pid).eq('status', 'active'), // 17 · DCC current revision
    supabase.from('daily_reports').select('id, report_date, status, weather, work_stopped_hours').eq('project_id', pid).order('report_date', { ascending: false }).limit(1), // 18
    null, // 19 · stock, read below for this project's orders only
    supabase.from('uosd').select('id', { count: 'exact', head: true }).eq('status', 'open'), // 20
    supabase.from('stock_docs').select('id, doc_type, number, doc_date, status').eq('project_id', pid).order('doc_date', { ascending: false }).limit(5), // 21
    supabase.from('wps_nodes').select('code, name'), // 22
    supabase.from('eq_usage').select('asset_id, work_date, work_hours').eq('project_id', pid).gte('work_date', d14ago), // 23
    supabase.from('eq_pm_plans').select('id, name, asset_id, class_code, every_hours, every_days').eq('is_active', true), // 24
  ]);
  const D = q.map((x: any) => x?.data ?? []) as any[][]; // 4 and 19 are filled in the second round
  const [bl, pol, inv, hks, , fc, plan, mrs, mrl, rfqs, pos, ts, eq, ncr, , hse, ptw, dcDocs, dr, , , sd, nodes, use, pms] = D;
  // Second round: only the rows that belong to what was just read, instead of the whole company's tables.
  const poIds = [...new Set(pol.filter((l) => l.po_status === 'approved').map((l) => l.po_id))];
  const [hkl, invs, serviced] = (await Promise.all([inChunks(hks.map((h) => h.id), (ids) => supabase.from('v_hakedis_lines').select('id, hakedis_id, po_id, period_no, cum_qty, prev_qty, unit_price, wps_code').in('hakedis_id', ids)),
    inChunks(poIds, (ids) => supabase.from('inventory_summary').select('id, in_stock, received, po_id').in('po_id', ids)),
    inChunks(eq.map((a) => a.id), (ids) => supabase.from('eq_work_orders').select('asset_id, pm_plan_id, meter_at, done_at').eq('kind', 'PM').eq('status', 'DONE').in('asset_id', ids))])) as any[][];
  const docs = dcDocs.map((d: any) => ({ id: d.id, number: d.number, title: d.title, status: d.cur?.purpose, review_code: d.cur?.review_code }));
  const uosd = (q[20] as any).count ?? 0;

  // Cost
  const appr = pol.filter((l) => l.po_status === 'approved');
  const lastHk = new Map<string, any>();
  for (const h of hks.filter((x) => x.status === 'approved' || x.status === 'paid')) if (!lastHk.has(h.po_id) || lastHk.get(h.po_id).period_no < h.period_no) lastHk.set(h.po_id, h);
  const top = (w?: string | null) => (w || '—').split('.')[0];
  // compute at leaf (full WPS code) level, then roll up to the main WPS, so the result matches the cost report
  const W: Record<string, { b: number; c: number; a: number }> = {};
  const add = (w: string | null, k: 'b' | 'c' | 'a', v: number) => { const t = w || '—'; W[t] ??= { b: 0, c: 0, a: 0 }; W[t][k] += v; };
  bl.forEach((b) => add(b.wps_code, 'b', (Number(b.original_amount) + Number(b.approved_changes)) * rate(b.currency)));
  appr.forEach((l) => add(l.wps_code, 'c', Number(l.amount) * rate(l.currency)));
  hkl.forEach((l) => { const h = lastHk.get(l.po_id); if (h && h.id === l.hakedis_id) add(l.wps_code, 'a', Number(l.cum_qty) * Number(l.unit_price) * rate(h.po?.currency)); });
  const invActual = inv.filter((i) => ['approved', 'paid'].includes(i.status)).reduce((a, i) => a + Number(i.net_amount) * rate(i.currency), 0);
  const seen = new Set<string>(); const etcBy: Record<string, number> = {};
  fc.forEach((f) => { if (!seen.has(f.wps_code)) { seen.add(f.wps_code); etcBy[f.wps_code] = Number(f.etc_amount); W[f.wps_code] ??= { b: 0, c: 0, a: 0 }; } });
  const wpsName = new Map(nodes.map((n) => [n.code, n.name]));
  const R: Record<string, { b: number; c: number; a: number; etc: number; eac: number }> = {};
  Object.entries(W).forEach(([code, v]) => { const etc = etcBy[code] ?? Math.max(v.b - Math.max(v.c, v.a), 0); const t = top(code); R[t] ??= { b: 0, c: 0, a: 0, etc: 0, eac: 0 }; R[t].b += v.b; R[t].c += v.c; R[t].a += v.a; R[t].etc += etc; R[t].eac += Math.max(v.c, v.a) + etc; });
  const wps = Object.entries(R).map(([code, v]) => ({ code, name: wpsName.get(code) ?? '', ...v, varc: v.b - v.eac })).sort((a, b) => a.code.localeCompare(b.code));
  const T = wps.reduce((a, r) => ({ b: a.b + r.b, c: a.c + r.c, a: a.a + r.a, eac: a.eac + r.eac }), { b: 0, c: 0, a: invActual, eac: 0 });

  // Cash (6 months)
  const months: string[] = []; const m0 = new Date(); m0.setDate(1);
  for (let i = 0; i < 6; i++) { const x = new Date(m0); x.setMonth(m0.getMonth() + i); months.push(x.toISOString().slice(0, 7)); }
  const cash = months.map((m) => ({ m, plan: plan.filter((p) => (p.due_date ?? '').slice(0, 7) === m).reduce((a, p) => a + Number(p.amount) * rate(p.po.currency), 0), due: inv.filter((i) => i.status !== 'paid' && (i.due_date ?? '').slice(0, 7) === m).reduce((a, i) => a + (Number(i.net_amount) + Number(i.vat_amount)) * rate(i.currency), 0) }));
  const overdue = plan.filter((p) => p.due_date && p.due_date < today).reduce((a, p) => a + Number(p.amount) * rate(p.po.currency), 0);
  const next30 = plan.filter((p) => p.due_date && p.due_date >= today && p.due_date <= d30).reduce((a, p) => a + Number(p.amount) * rate(p.po.currency), 0)
    + inv.filter((i) => i.status !== 'paid' && i.due_date && i.due_date <= d30).reduce((a, i) => a + (Number(i.net_amount) + Number(i.vat_amount)) * rate(i.currency), 0);

  // Procurement funnel
  const mrIds = new Set(mrs.map((m) => m.id));
  const lines = mrl.filter((l) => mrIds.has(l.mr_id) && l.mr_status === 'approved');
  const funnel = [
    { k: tx('Approved MR items'), n: lines.length },
    { k: tx('Sent out for quotes'), n: lines.filter((l) => Number(l.rfq_qty) > 0 || Number(l.ordered_qty) > 0).length },
    { k: tx('Order placed'), n: lines.filter((l) => Number(l.ordered_qty) >= Number(l.qty)).length },
    { k: tx('PO lines received'), n: appr.filter((l) => Number(l.received_qty) >= Number(l.qty)).length, of: appr.length },
  ];
  const noBuyer = lines.filter((l) => !l.buyer_name && Number(l.ordered_qty) < Number(l.qty)).length;

  // Expediting
  const byPo = new Map<string, any>();
  appr.forEach((l) => { const p = byPo.get(l.po_id) ?? { id: l.po_id, number: l.po_number, vendor: l.vendor_name, q: 0, r: 0, ros: null as string | null, val: 0 }; p.q += Number(l.qty); p.r += Math.min(Number(l.received_qty), Number(l.qty)); p.val += Number(l.amount) * rate(l.currency); if (l.ros_date && (!p.ros || l.ros_date < p.ros)) p.ros = l.ros_date; byPo.set(l.po_id, p); });
  const track = Array.from(byPo.values()).map((p) => ({ ...p, pct: p.q ? p.r / p.q : 0, late: p.ros && p.ros < today && p.r < p.q, days: p.ros ? Math.round((Date.parse(p.ros) - Date.parse(today)) / 864e5) : null })).filter((p) => p.pct < 1).sort((a, b) => (a.days ?? 999) - (b.days ?? 999));

  // Warehouse
  const poSet = new Set(appr.map((l) => l.po_id));
  const stockItems = invs.filter((s) => poSet.has(s.po_id));
  const received = stockItems.reduce((a, s) => a + Number(s.received), 0);

  // Progress payments / invoices
  const hkRows = hks.map((h) => {
    const L = hkl.filter((l) => l.hakedis_id === h.id);
    const cum = L.reduce((a, l) => a + Number(l.cum_qty) * Number(l.unit_price), 0), prev = L.reduce((a, l) => a + Number(l.prev_qty) * Number(l.unit_price), 0);
    return { id: h.id, po: h.po?.number, vendor: h.po?.vendors?.name, no: h.period_no, status: h.status, period: cum - prev, cum };
  }).sort((a, b) => (a.status === 'paid' ? 1 : 0) - (b.status === 'paid' ? 1 : 0));
  const invExc = inv.filter((i) => i.status === 'exception');
  const invOpen = inv.filter((i) => ['received', 'matched', 'exception', 'approved'].includes(i.status));

  // Site
  const days: string[] = []; for (let i = 13; i >= 0; i--) days.push(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
  const mh = days.map((d) => ({ d, v: ts.filter((t) => t.work_date === d).reduce((a, t) => a + t.headcount * (Number(t.hours) + Number(t.overtime_hours)), 0), hc: ts.filter((t) => t.work_date === d).reduce((a, t) => a + t.headcount, 0) }));
  const lastDay = [...mh].reverse().find((x) => x.v > 0);
  // Machines of the project (hand tools left out): those that ran on the last day with a usage record, those that stood, and those out of order.
  const machines = eq.filter((a) => a.eq_classes?.grp !== 'TOOL'), lastUse = use.reduce((d, u) => (u.work_date > d ? u.work_date : d), '');
  const ran = new Set(use.filter((u) => u.work_date === lastUse && Number(u.work_hours) > 0).map((u) => u.asset_id));
  const onSite = machines.filter((a) => a.status === 'ASSIGNED');
  const plansOf = (a: any) => pms.filter((m) => m.asset_id === a.id || (!m.asset_id && m.class_code === a.class_code));
  const eqStat = { working: onSite.filter((a) => ran.has(a.id)).length, idle: onSite.filter((a) => !ran.has(a.id)).length, down: machines.length - onSite.length,
    service: machines.filter((a) => pmDue(a, plansOf(a), serviced.filter((w) => w.asset_id === a.id)).some((x) => x.state === 'over')).map((a) => a.code as string) };

  // Quality & HSE
  const ncrOpen = ncr.filter((n) => !['closed', 'void'].includes(n.status));
  const lti = hse.filter((h) => h.event_type === 'lti');
  const lastLti = lti[0]?.event_date ?? null;
  const safeDays = lastLti ? Math.round((Date.parse(today) - Date.parse(lastLti)) / 864e5) : null;
  const hseCount = (k: string) => hse.filter((h) => h.event_type === k).length;

  // Attention list
  const att: { lvl: 'r' | 'a' | 'b'; t: string; s: string; href: string }[] = [];
  const mrW = mrs.filter((m) => m.status === 'waiting').length, poW = pos.filter((p) => p.status === 'waiting').length;
  if (mrW) att.push({ lvl: 'a', t: tx('{n} requisitions awaiting approval', { n: mrW }), s: tx('MR approval chain'), href: '/app/requisitions?f_status=waiting' });
  if (poW) att.push({ lvl: 'a', t: tx('{n} orders awaiting approval', { n: poW }), s: tx('PO approval chain'), href: '/app/orders?f_status=waiting' });
  track.filter((p) => p.late).slice(0, 3).forEach((p) => att.push({ lvl: 'r', t: tx('{number} ROS passed', { number: p.number }), s: `${p.vendor ?? ''} · ${tx('delivered {n}%', { n: Math.round(p.pct * 100) })}`, href: `/app/orders/${p.id}?sekme=takip` }));
  invExc.forEach((i) => att.push({ lvl: 'r', t: tx('Invoice {no} in exception', { no: i.invoice_no }), s: `${i.vendors?.name ?? ''} · ${tx('quantity/price mismatch')}`, href: `/app/cost/invoices/${i.id}` }));
  hkRows.filter((h) => h.status === 'waiting').forEach((h) => att.push({ lvl: 'a', t: tx('Progress payment {no} in approval', { no: h.no }), s: `${h.po} · ${h.vendor ?? ''}`, href: `/app/cost/progress-payments/${h.id}` }));
  ncrOpen.filter((n) => n.due_date && n.due_date < today).forEach((n) => att.push({ lvl: 'r', t: tx('{number} is past due', { number: n.number }), s: n.title, href: '/app/site/ncr' }));
  ptw.filter((p) => p.valid_to && p.valid_to < new Date().toISOString()).forEach((p) => att.push({ lvl: 'r', t: tx('Permit {number} expired, still open', { number: p.number }), s: tx('Must be closed at end of shift'), href: '/app/site/permits' }));
  if (eqStat.service.length) att.push({ lvl: 'a', t: tx('Service due: {codes}', { codes: eqStat.service.slice(0, 3).join(', ') + (eqStat.service.length > 3 ? ` +${eqStat.service.length - 3}` : '') }), s: tx('Planned maintenance is overdue'), href: '/app/equipment/maintenance?tab=pm' });
  docs.filter((x) => x.review_code === 'C').forEach((x) => att.push({ lvl: 'a', t: tx('{number} returned with code C', { number: x.number }), s: tx('Must be revised and resubmitted'), href: `/app/dcc/documents/${x.id}` }));
  if (noBuyer) att.push({ lvl: 'b', t: tx('{n} MR items without a buyer', { n: noBuyer }), s: tx('Must be assigned to purchasing'), href: '/app/requisitions/items' });
  if (overdue > 0) att.push({ lvl: 'r', t: tx('Overdue payment plan'), s: tx('In the "earlier" column of the cash flow'), href: '/app/cost/cash-flow' });
  const order = { r: 0, a: 1, b: 2 } as const;
  att.sort((a, b) => order[a.lvl] - order[b.lvl]);

  return {
    T, wps, cash, overdue, next30, funnel, noBuyer, rfqOpen: rfqs.filter((r) => r.status === 'open').length, track, trackLate: track.filter((p) => p.late).length,
    stock: { items: stockItems.length, received, uosd, recent: sd },
    hkRows, invExc, invOpen, mh, lastDay, eqStat,
    q: { ncrOpen, ncrMajor: ncrOpen.filter((n) => n.severity !== 'minor').length, irPending: (q[14] as any).count ?? 0, safeDays, nearMiss: hseCount('near_miss'), firstAid: hseCount('first_aid'), lti: lti.length, lostDays: hse.reduce((a, h) => a + Number(h.lost_days), 0), ptwOpen: ptw.length, docC: docs.filter((x) => x.review_code === 'C').length, docIfc: docs.filter((x) => x.status === 'IFC').length, docs: docs.length, hseOpen: hse.filter((h) => h.status !== 'closed').length },
    daily: dr[0] ?? null, att, poCount: byPo.size,
  };
}
void under; void hakedisCalc;
