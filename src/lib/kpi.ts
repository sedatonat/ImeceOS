import type { SupabaseClient } from '@supabase/supabase-js';
import { rateFn } from './cost';
import { tx } from './tx';

/** KPI engine: computed in one place; the dashboard, the KPI center and the month-end freeze read the same function. */
export type KItem = { ref_type: string; ref_id: string; label: string; sub?: string; amount: number; ok: boolean; why?: string; href: string };
export type KRes = { code: string; num_count: number; den_count: number; num_amount: number; den_amount: number; items: KItem[] };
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
  return out;
}
