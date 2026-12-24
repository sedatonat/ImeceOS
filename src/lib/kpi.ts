import type { SupabaseClient } from '@supabase/supabase-js';
import { rateFn } from './cost';
import { tx } from './tx';
import { stdev } from './vendorscore';
import { avgDays, daysBetween, lineDateMoves, revisionRate, type DateChange } from './kpi-control';
import { insightKpis } from './kpi-insight';
import { fmtDay } from './format';

/** KPI engine: computed in one place; the dashboard, the KPI center and the month-end freeze read the same function. */
export type KItem = { ref_type: string; ref_id: string; label: string; sub?: string; amount: number; ok: boolean; why?: string; href: string };
export type KRes = { code: string; num_count: number; den_count: number; num_amount: number; den_amount: number; items: KItem[]; unit?: 'days' /* value KPI: num_amount holds the value, lower is better */; avgSlip?: number | null /* DREV: average slip of moved lines, days */ };
/** Value KPIs measured in days (not a percentage). */
export const DAY_KPIS = ['MRPO', 'LTVAR', 'INVAPP', 'POACK', 'NCRCLOSE', 'CARCLOSE'];
/** Percentage KPIs where the numerator counts the bad records (lower is better); items with ok = false are those records. */
export const LOWER_KPIS = ['DREV', 'LATEMR', 'CANC'];
export const pct = (n: number, d: number) => (d ? (n / d) * 100 : null);

export async function computeKpis(s: SupabaseClient, pid: string, job: string, period: string /* 'YYYY-MM' | 'all' */): Promise<Record<string, KRes>> {
  const rate = await rateFn(s);
  const inP = (d?: string | null) => period === 'all' || (d ?? '').slice(0, 7) === period;
  const [{ data: pos }, { data: inv }, { data: mrs }] = await Promise.all([
    s.from('v_po').select('id, number, title, status, bidding_type, created_at, currency, gross_total, net_total, po_type, vendor_name, is_blanket, blanket_id').eq('job_no', job),
    s.from('invoices').select('id, invoice_no, invoice_date, po_id, status, net_amount, currency, vendors(name)').eq('project_id', pid),
    s.from('mr').select('id, number, title, urgency, urgency_reason, created_at, status').eq('project_id', pid),
  ]);
  const { data: rfqMap } = await s.from('po').select('id, rfq_id').eq('job_no', job);
  const rmap = new Map((rfqMap ?? []).map((x) => [x.id, x.rfq_id]));
  (pos ?? []).forEach((p: any) => (p.rfq_id = rmap.get(p.id) ?? null));
  const appr = ((pos ?? []) as any[]).filter((p) => ['approved', 'closed'].includes(p.status) && inP(p.created_at));
  const ids = appr.map((p) => p.id);
  const rfqIds = Array.from(new Set(appr.map((p) => p.rfq_id).filter(Boolean))) as string[];
  const [{ data: rv }, { data: ap }, { data: match }, { data: hk }, { data: hkl }] = await Promise.all([
    rfqIds.length ? s.from('rfq_vendors_r').select('rfq_id, vendor_id, status, quote_total, tech_result').in('rfq_id', rfqIds) : Promise.resolve({ data: [] as any[] }),
    ids.length ? s.from('po_approvals').select('po_id, decided_at, decision').in('po_id', ids) : Promise.resolve({ data: [] as any[] }),
    ids.length ? s.from('v_match').select('po_id, po_line_id, po_number, description, received_qty, invoiced_qty, po_price, material_type').in('po_id', ids) : Promise.resolve({ data: [] as any[] }),
    ids.length ? s.from('hakedis').select('id, po_id, period_no, status').in('po_id', ids).in('status', ['approved', 'paid']) : Promise.resolve({ data: [] as any[] }),
    s.from('v_hakedis_lines').select('hakedis_id, po_id, cum_qty, unit_price'),
  ]);
  const amt = (p: any) => Number(p.net_total ?? p.gross_total ?? 0) * rate(p.currency);
  const href = (p: any) => `/app/orders/${p.id}`;
  const R = (code: string, items: KItem[]): KRes => ({ code, items, den_count: items.length, num_count: items.filter((i) => i.ok).length, den_amount: items.reduce((a, i) => a + i.amount, 0), num_amount: items.filter((i) => i.ok).reduce((a, i) => a + i.amount, 0) });
  const poItem = (p: any, ok: boolean, why?: string): KItem => ({ ref_type: 'po', ref_id: p.id, label: p.number, sub: `${p.vendor_name ?? ''} · ${p.title ?? ''}`, amount: amt(p), ok, why, href: href(p) });
  const BT: Record<string, string> = { competitive: tx('Competitive RFQ'), e_auction: tx('E-auction'), sole_source: tx('Sole source'), client_nominated: tx('Client nominated'), framework: tx('Framework call-off'), own_initiative: tx('Site team\'s own initiative') };
  const out: Record<string, KRes> = {};

  out.COMP = R('COMP', appr.map((p) => poItem(p, ['competitive', 'e_auction'].includes(p.bidding_type), BT[p.bidding_type] ?? tx('Bidding type not entered'))));
  out.TRACE = R('TRACE', appr.map((p) => { const bad = p.bidding_type === 'own_initiative' || (!p.rfq_id && p.bidding_type === 'sole_source'); return poItem(p, !bad, bad ? `${BT[p.bidding_type]} · ${tx('no RFQ')}` : undefined); }));
  out.RFQS = R('RFQS', appr.filter((p) => p.rfq_id).map((p) => {
    const v = (rv ?? []).filter((x) => x.rfq_id === p.rfq_id); const quoted = v.filter((x) => x.quote_total !== null || x.status === 'quoted');
    const tech = quoted.every((x) => x.tech_result); const ok = v.length >= 3 && quoted.length >= 2 && tech;
    return poItem(p, ok, ok ? undefined : [v.length < 3 ? tx('{n} invited', { n: v.length }) : '', quoted.length < 2 ? tx('{n} quotes', { n: quoted.length }) : '', !tech ? tx('technical eval. missing') : ''].filter(Boolean).join(' · '));
  }));
  out.TBE = R('TBE', (rv ?? []).filter((x) => x.quote_total !== null || x.status === 'quoted').map((x) => { const p = appr.find((y) => y.rfq_id === x.rfq_id)!; return { ref_type: 'rfq', ref_id: x.rfq_id, label: p?.number ?? 'RFQ', sub: tx('bidder'), amount: 1, ok: !!x.tech_result, why: x.tech_result ? undefined : tx('no technical evaluation'), href: `/app/rfq/${x.rfq_id}?sekme=teknik` }; }));
  const invP = (inv ?? []).filter((i) => inP(i.invoice_date));
  out.ERPONLY = R('ERPONLY', invP.map((i: any) => ({ ref_type: 'invoice', ref_id: i.id, label: i.invoice_no, sub: i.vendors?.name, amount: Number(i.net_amount) * rate(i.currency), ok: !!i.po_id, why: i.po_id ? undefined : tx('invoice without order'), href: `/app/cost/invoices/${i.id}` })));
  const lastAppr = (id: string) => (ap ?? []).filter((x) => x.po_id === id && x.decision === 'approved' && x.decided_at).map((x) => x.decided_at as string).sort().pop();
  out.IMPOSED = R('IMPOSED', appr.filter((p) => (inv ?? []).some((i) => i.po_id === p.id)).map((p) => {
    const first = (inv ?? []).filter((i) => i.po_id === p.id).map((i) => i.invoice_date).sort()[0]; const a = lastAppr(p.id);
    const bad = !!a && !!first && a.slice(0, 10) > first; return poItem(p, !bad, bad ? tx('invoice {invoice} · approval {approval}', { invoice: first, approval: a!.slice(0, 10) }) : undefined);
  }));
  const invoicedByLine = new Map<string, number>();
  (match ?? []).forEach((m) => invoicedByLine.set(m.po_line_id, Number(m.invoiced_qty)));
  const mat = (match ?? []).filter((m) => m.material_type !== 'service' && Number(m.invoiced_qty) > 0);
  out.WHS = R('WHS', mat.map((m) => { const p = appr.find((x) => x.id === m.po_id)!; const r = rate(p?.currency); const paid = Number(m.invoiced_qty) * Number(m.po_price) * r; const rec = Math.min(Number(m.received_qty), Number(m.invoiced_qty)) * Number(m.po_price) * r;
    return { ref_type: 'po_line', ref_id: m.po_line_id, label: m.po_number, sub: m.description, amount: paid, ok: rec >= paid - 0.01, why: rec >= paid - 0.01 ? undefined : tx('invoiced {inv} · received {rec}', { inv: Number(m.invoiced_qty), rec: Number(m.received_qty) }), href: `/app/orders/${m.po_id}` }; }));
  // WHS is weighted by amount: numerator = received amount
  out.WHS.num_amount = mat.reduce((a, m) => { const p = appr.find((x) => x.id === m.po_id); return a + Math.min(Number(m.received_qty), Number(m.invoiced_qty)) * Number(m.po_price) * rate(p?.currency); }, 0);
  out.BA = R('BA', appr.map((p) => poItem(p, p.bidding_type === 'framework' || !!p.blanket_id || p.is_blanket, undefined)));
  const so = appr.filter((p) => ['SO', 'SC'].includes(p.po_type));
  out.SOREC = R('SOREC', so.map((p) => {
    const last = (hk ?? []).filter((h) => h.po_id === p.id).sort((a, b) => b.period_no - a.period_no)[0];
    const done = last ? (hkl ?? []).filter((l) => l.hakedis_id === last.id).reduce((a, l) => a + Number(l.cum_qty) * Number(l.unit_price), 0) * rate(p.currency) : 0;
    return { ...poItem(p, false, last ? tx('progress payment {n}', { n: last.period_no }) : tx('no approved progress payment')), amount: amt(p), ok: false, _done: done } as any;
  }));
  out.SOREC.num_amount = (out.SOREC.items as any[]).reduce((a, i) => a + i._done, 0);
  out.SOREC.num_count = out.SOREC.items.length ? out.SOREC.num_amount / Math.max(out.SOREC.den_amount, 1) * out.SOREC.items.length : 0;
  const mrP = (mrs ?? []).filter((m) => inP(m.created_at) && m.status !== 'draft');
  out.URG = R('URG', mrP.map((m) => ({ ref_type: 'mr', ref_id: m.id, label: m.number, sub: m.title, amount: 1, ok: (m.urgency ?? 'normal') === 'normal', why: m.urgency !== 'normal' ? `${m.urgency}${m.urgency_reason ? ' · ' + m.urgency_reason : ''}` : undefined, href: `/app/requisitions/${m.id}` })));
  Object.assign(out, await supplyKpis(s, pid, inP, mrP));
  Object.assign(out, await controlKpis(s, pid, job, inP, appr, ap ?? []));
  Object.assign(out, await insightKpis(s, pid, job, inP, rate));
  return out;
}

/** DREV, INVAPP, POACK (0095). Each block is skipped if its query fails (e.g. before 0095 is applied). */
async function controlKpis(s: SupabaseClient, pid: string, job: string, inP: (d?: string | null) => boolean, appr: any[], ap: any[]): Promise<Record<string, KRes>> {
  const out: Record<string, KRes> = {};
  const R = (code: string, items: KItem[]): KRes => ({ code, items, den_count: items.length, num_count: items.filter((i) => i.ok).length, den_amount: items.length, num_amount: items.filter((i) => i.ok).length });
  const ids = appr.map((p) => p.id);
  const num = new Map(appr.map((p) => [p.id, p]));
  // DREV: lines of approved POs in the period whose committed date moved after approval.
  if (ids.length) {
    const [{ data: ln, error: e1 }, { data: hd, error: e2 }, { data: log, error: e3 }] = await Promise.all([
      s.from('po_lines_r').select('id, po_id, ros_date, item_no, description').in('po_id', ids).eq('deleted', false),
      s.from('po').select('id, delivery_date').in('id', ids),
      s.from('po_change_log').select('po_id, line_id, field, old_value, new_value, changed_at').in('po_id', ids).in('field', ['delivery_date', 'ros_date']),
    ]);
    if (!e1 && !e2 && !e3) {
      const del = new Map(((hd ?? []) as any[]).map((h) => [h.id, h.delivery_date]));
      const L = new Map(((ln ?? []) as any[]).map((l) => [l.id, l]));
      const mv = lineDateMoves(((ln ?? []) as any[]).map((l) => ({ id: l.id, po_id: l.po_id, ros_date: l.ros_date, po_delivery_date: del.get(l.po_id) ?? null })), (log ?? []) as DateChange[]);
      const items: KItem[] = mv.map((m) => { const l = L.get(m.id); const p = num.get(m.po_id);
        return { ref_type: 'po_line', ref_id: m.id, label: p?.number ?? '', sub: `${l?.item_no ?? ''} · ${l?.description ?? ''}`, amount: 1, ok: !m.moved, why: m.moved ? tx('delivery date moved {d} days', { d: m.slip ?? 0 }) : undefined, href: `/app/orders/${m.po_id}?sekme=revizyon` }; });
      const rr = revisionRate(mv);
      out.DREV = { code: 'DREV', items, den_count: rr.total, num_count: rr.moved, den_amount: rr.total, num_amount: rr.moved, avgSlip: avgDays(mv.filter((m) => m.moved).map((m) => m.slip)) };
    }
  }
  // INVAPP: invoice receipt → approval, period = month of approval.
  const { data: inv, error: e4 } = await s.from('invoices').select('id, invoice_no, received_at, approved_at, vendors(name)').eq('project_id', pid).not('approved_at', 'is', null);
  if (!e4) {
    const rows = ((inv ?? []) as any[]).filter((i) => inP(i.approved_at)).map((i) => ({ i, d: daysBetween(i.received_at, i.approved_at) })).filter((x) => x.d !== null).map((x) => ({ ...x, d: Math.max(0, x.d as number) }));
    const avg = avgDays(rows.map((x) => x.d)) ?? 0;
    out.INVAPP = { ...R('INVAPP', rows.map(({ i, d }) => ({ ref_type: 'invoice', ref_id: i.id, label: i.invoice_no, sub: i.vendors?.name, amount: d, ok: d <= avg, why: d > avg ? tx('{d} days to approve', { d }) : undefined, href: `/app/cost/invoices/${i.id}` }))), unit: 'days' };
    out.INVAPP.num_amount = avg;
  }
  // POACK: first PO approval → vendor acknowledgement.
  const { data: ack, error: e5 } = await s.from('po').select('id, vendor_ack_at').eq('job_no', job).not('vendor_ack_at', 'is', null);
  if (!e5) {
    const first = new Map<string, string>();
    for (const a of ap) if (a.decision === 'approved' && a.decided_at && (!first.has(a.po_id) || a.decided_at < first.get(a.po_id)!)) first.set(a.po_id, a.decided_at);
    const rows = ((ack ?? []) as any[]).filter((x) => num.has(x.id) && first.has(x.id)).map((x) => ({ p: num.get(x.id), d: Math.max(0, daysBetween(first.get(x.id)!.slice(0, 10), x.vendor_ack_at) ?? 0) }));
    const avg = avgDays(rows.map((x) => x.d)) ?? 0;
    out.POACK = { ...R('POACK', rows.map(({ p, d }) => ({ ref_type: 'po', ref_id: p.id, label: p.number, sub: `${p.vendor_name ?? ''} · ${p.title ?? ''}`, amount: d, ok: d <= avg, why: d > avg ? tx('{d} days to acknowledge', { d }) : undefined, href: `/app/orders/${p.id}` }))), unit: 'days' };
    out.POACK.num_amount = avg;
  }
  return out;
}

/** Supply KPIs from v_vendor_perf_lines (original committed date) and the MR → PO chain. Period = month of the last receipt / of the MR. */
async function supplyKpis(s: SupabaseClient, pid: string, inP: (d?: string | null) => boolean, mrP: any[]): Promise<Record<string, KRes>> {
  const out: Record<string, KRes> = {};
  const { data: pl } = await s.from('v_vendor_perf_lines').select('po_line_id, po_id, po_number, description, ordered_qty, received_qty, rejected_qty, committed_date, last_receipt, on_time, otif, full_qty, lead_days').eq('project_id', pid).eq('delivered', true);
  const lines = ((pl ?? []) as any[]).filter((l) => inP(l.last_receipt));
  const dated = lines.filter((l) => l.committed_date);
  const R = (code: string, items: KItem[]): KRes => ({ code, items, den_count: items.length, num_count: items.filter((i) => i.ok).length, den_amount: items.length, num_amount: items.filter((i) => i.ok).length });
  const li = (l: any, ok: boolean, why?: string): KItem => ({ ref_type: 'po_line', ref_id: l.po_line_id, label: l.po_number, sub: l.description, amount: 1, ok, why, href: `/app/orders/${l.po_id}?sekme=takip` });
  const late = (l: any) => tx('received {r} · committed {c}', { r: fmtDay(l.last_receipt), c: fmtDay(l.committed_date) });
  const short = (l: any) => tx('received {r} of {q}', { r: Number(l.received_qty), q: Number(l.ordered_qty) });
  out.OTD = R('OTD', dated.map((l) => li(l, l.on_time, l.on_time ? undefined : late(l))));
  out.OTIF = R('OTIF', dated.map((l) => li(l, l.otif, l.otif ? undefined : [!l.on_time ? late(l) : '', !l.full_qty ? short(l) : ''].filter(Boolean).join(' · '))));
  out.PERFECT = R('PERFECT', dated.map((l) => { const ok = l.otif && !(Number(l.rejected_qty) > 0); return li(l, ok, ok ? undefined : [!l.otif ? tx('not on time / in full') : '', Number(l.rejected_qty) > 0 ? tx('rejected {n}', { n: Number(l.rejected_qty) }) : ''].filter(Boolean).join(' · ')); }));
  // Lead-time variance: standard deviation of lead days; items outside one deviation of the mean are flagged.
  const ld = lines.filter((l) => l.lead_days !== null).map((l) => Number(l.lead_days));
  const sd = stdev(ld); const mean = ld.length ? ld.reduce((a, x) => a + x, 0) / ld.length : 0;
  out.LTVAR = { ...R('LTVAR', lines.filter((l) => l.lead_days !== null).map((l) => { const ok = sd === null || Math.abs(Number(l.lead_days) - mean) <= sd; return li(l, ok, ok ? undefined : tx('lead time {d} days · mean {m}', { d: Number(l.lead_days), m: Math.round(mean) })); })), unit: 'days' };
  out.LTVAR.num_amount = sd === null ? 0 : Math.round(sd * 10) / 10;
  // MR → PO cycle: MR creation to the first approval of a PO ordering one of its lines.
  const mrIds = mrP.map((m) => m.id);
  const { data: ml } = mrIds.length ? await s.from('mr_lines').select('id, mr_id').in('mr_id', mrIds) : { data: [] as any[] };
  const mlIds = (ml ?? []).map((x: any) => x.id);
  const { data: pol } = mlIds.length ? await s.from('po_lines_r').select('mr_line_id, po_id').in('mr_line_id', mlIds).eq('deleted', false) : { data: [] as any[] };
  const poIds = Array.from(new Set((pol ?? []).map((x: any) => x.po_id)));
  const { data: apr } = poIds.length ? await s.from('po_approvals').select('po_id, decided_at').in('po_id', poIds).eq('decision', 'approved') : { data: [] as any[] };
  const issued = new Map<string, string>();
  (apr ?? []).forEach((a: any) => { if (a.decided_at && (!issued.has(a.po_id) || a.decided_at < issued.get(a.po_id)!)) issued.set(a.po_id, a.decided_at); });
  const mrOf = new Map((ml ?? []).map((x: any) => [x.id, x.mr_id]));
  const firstPo = new Map<string, string>();
  (pol ?? []).forEach((x: any) => { const m = mrOf.get(x.mr_line_id); const d = issued.get(x.po_id); if (m && d && (!firstPo.has(m) || d < firstPo.get(m)!)) firstPo.set(m, d); });
  const cyc = mrP.filter((m) => firstPo.has(m.id)).map((m) => ({ m, days: Math.max(0, Math.round((Date.parse(firstPo.get(m.id)!) - Date.parse(m.created_at)) / 864e5)) }));
  const avg = cyc.length ? cyc.reduce((a, x) => a + x.days, 0) / cyc.length : 0;
  out.MRPO = { ...R('MRPO', cyc.map(({ m, days }) => ({ ref_type: 'mr', ref_id: m.id, label: m.number, sub: m.title, amount: days, ok: days <= avg, why: days > avg ? tx('{d} days to PO', { d: days }) : undefined, href: `/app/requisitions/${m.id}` }))), unit: 'days' };
  out.MRPO.num_amount = Math.round(avg * 10) / 10;
  return out;
}
