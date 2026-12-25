import type { SupabaseClient } from '@supabase/supabase-js';
import { loadPackageFloats } from './proc-float-load';
import { minStockPlan } from './minstock';
import { pickWeights, scorecard } from './vendorscore';
import { fxExposure, toTry, type Commit } from './fx-exposure';
import { tx } from './tx';
import { milestoneRows } from './control-alerts';
import { fetchAll } from './fetch-all';
import { todayIst } from './day';
import { fmtDay } from './format';

export type CRow = { label: string; sub?: string; href: string; when?: string | null; action?: { label: string; href: string } };
export type CQuestion = { key: string; title: string; why: string; rows: CRow[]; tone: 'danger' | 'warn' | 'info'; extra?: string; error?: boolean };

/** Runs one block; a failing query (missing table / column, RLS) leaves that block empty instead of breaking the page. */
async function safe<T>(f: () => Promise<NoInfer<T>>, fallback: T): Promise<{ v: T; error: boolean }> {
  try { return { v: await f(), error: false }; } catch { return { v: fallback, error: true }; }
}

/** Supply control centre: five questions, each a count and a click-through list, from existing data. */
export async function supplyControl(s: SupabaseClient, today = todayIst()): Promise<CQuestion[]> {
  const in30 = new Date(Date.parse(today + 'T00:00:00Z') + 30 * 864e5).toISOString().slice(0, 10);

  // 1. Late or will miss ROS: procurement float (0075).
  const late = safe(async () => (await loadPackageFloats(s, today))
    .filter((f) => f.basis !== 'delivered' && f.basis !== 'no-ros' && (f.lateVsRos || (f.float !== null && f.float < 0)))
    .sort((a, b) => (a.float ?? 0) - (b.float ?? 0))
    .map((f) => ({ label: f.package_code, sub: `${f.title} · ${tx('float {f} d · ROS {ros} · expected {e}', { f: f.float, ros: fmtDay(f.ros), e: fmtDay(f.expected) })}`, href: f.po_id ? `/app/orders/${f.po_id}?sekme=takip` : `/app/expediting/calendar?p=${f.id}`, when: f.ros })), [] as CRow[]);

  // 2. Vendors below their scorecard band (watch = under the approved band, 0079).
  const vendors = safe(async () => {
    const { data: vs, error } = await s.from('vendors').select('id, name, category_codes, status').eq('status', 'active').limit(3000);
    if (error) throw error;
    // Delivery figures only for the firms that are judged here: the view also holds the thousands of candidates of the directory.
    const [{ data: perf, error: e2 }, { data: vpr }, { data: ws }] = await Promise.all([
      s.from('v_vendor_perf').select('*').in('vendor_id', (vs ?? []).map((v: any) => v.id)), s.from('vendor_period_ratings').select('vendor_id, criterion, score').limit(20000), s.from('vendor_score_weights').select('*'),
    ]);
    if (e2) throw e2;
    return ((vs ?? []) as any[]).flatMap((v) => {
      const w = pickWeights(ws, v.category_codes ?? []);
      const c = scorecard((perf ?? []).find((x: any) => x.vendor_id === v.id), ((vpr ?? []) as any[]).filter((x) => x.vendor_id === v.id), w);
      return c.band === 'watch' ? [{ label: v.name, sub: tx('score {s} · approved band {b}', { s: Math.round(c.score ?? 0), b: w.approved }), href: `/app/vendors/${v.id}` }] : [];
    });
  }, [] as CRow[]);

  // 3. Open supply risks past their review date (0080).
  const risks = safe(async () => {
    const { data, error } = await s.from('supply_risks').select('id, title, review_due, score').eq('status', 'open').lt('review_due', today).order('review_due');
    if (error) throw error;
    return ((data ?? []) as any[]).map((r) => ({ label: r.title, sub: tx('score {s}', { s: r.score }), href: `/app/supply-risks?id=${r.id}`, when: r.review_due }));
  }, [] as CRow[]);

  // 4. Bonds expiring within 30 days (0074) and the open FX exposure total.
  const bonds = safe(async () => {
    const { data, error } = await s.from('fin_bonds').select('id, bond_type, bond_no, amount, currency, expiry_date, vendors(name)').eq('status', 'active').not('expiry_date', 'is', null).lte('expiry_date', in30).order('expiry_date');
    if (error) throw error;
    return ((data ?? []) as any[]).map((b) => ({ label: b.bond_no ?? b.bond_type, sub: `${b.vendors?.name ?? ''} · ${Number(b.amount).toLocaleString()} ${b.currency}`, href: `/app/cost/bonds?id=${b.id}&durum=all`, when: b.expiry_date }));
  }, [] as CRow[]);
  const fx = safe(async () => {
    const [{ data: pos }, { data: inv }, { data: projects }, { data: fs }, { data: rates }] = await Promise.all([
      s.from('v_po').select('id, job_no, currency, net_total, status').eq('status', 'approved').limit(5000),
      fetchAll(() => s.from('invoices').select('po_id, net_amount, status')),
      s.from('projects').select('id, job_no, name'), s.from('fin_settings').select('project_id, currency'),
      s.from('exchange_rates').select('currency, rate_try, rate_date').order('rate_date', { ascending: false }).limit(500),
    ]);
    const rate = new Map<string, number>(); for (const r of (rates ?? []) as any[]) if (!rate.has(r.currency)) rate.set(r.currency, Number(r.rate_try));
    const invd = new Map<string, number>(); for (const i of (inv ?? []) as any[]) if (i.po_id && i.status !== 'rejected') invd.set(i.po_id, (invd.get(i.po_id) ?? 0) + Number(i.net_amount ?? 0));
    const prj = new Map(((projects ?? []) as any[]).map((p) => [p.job_no, p])); const pc = new Map(((fs ?? []) as any[]).map((x) => [x.project_id, x.currency]));
    const commits: Commit[] = ((pos ?? []) as any[]).map((p) => { const pr = prj.get(p.job_no); return { project: pr ? `${pr.job_no}` : (p.job_no ?? '—'), projectCur: (pr && pc.get(pr.id)) || 'TRY', currency: p.currency ?? 'TRY', open: Math.max(Number(p.net_total ?? 0) - (invd.get(p.id) ?? 0), 0) }; });
    // Total open commitment in a currency other than the project currency, in TRY.
    return fxExposure(commits, rate, 10).filter((r) => r.currency !== r.projectCur).reduce((a, r) => a + (toTry(r.open, r.currency, rate) ?? 0), 0);
  }, 0);

  // 5. Stock below the reorder point: same rule as the minimum stock screen.
  const stock = safe(async () => {
    const { data: mins, error } = await s.from('min_stock').select('id, stock_code, description, min_qty, reorder_qty, lead_days, daily_usage, policy, cover_days');
    if (error) throw error;
    const { data: vmin, error: e2 } = (mins ?? []).length ? await s.from('v_min_stock').select('id, on_hand, on_order, open_req') : { data: [] as any[], error: null };
    if (e2) throw e2;
    const by = new Map(((vmin ?? []) as any[]).map((v) => [v.id, v]));
    return ((mins ?? []) as any[]).map((m) => ({ m, p: minStockPlan(m, by.get(m.id) ?? {}) })).filter((x) => x.p.state !== 'ok')
      .map(({ m, p }) => ({ label: m.stock_code ?? m.description, sub: tx('on hand {h} · on the way {o} · requested {r} · min {min} · suggested {q}', { h: p.h, o: p.onOrder, r: p.openReq, min: p.min, q: p.q }), href: '/app/warehouse/minimum' }));
  }, [] as CRow[]);

  // Wave 2 track B tables (0083 QC hold, 0084 shipment exceptions): guarded, an error before those migrations only hides the block.
  const qc = safe(async () => {
    const { data, error } = await s.from('wh_qc_holds').select('id, doc_id, qty, held_at, inventory_items(inv_no, description)').eq('status', 'pending').order('held_at').limit(500);
    if (error) throw error;
    return ((data ?? []) as any[]).map((h) => ({ label: h.inventory_items?.inv_no ?? tx('Line item'), sub: `${h.inventory_items?.description ?? ''} · ${Number(h.qty)}`, href: '/app/warehouse/qc-hold', when: h.held_at }));
  }, [] as CRow[]);
  const exc = safe(async () => {
    const { data, error } = await s.from('lg_shipment_exceptions').select('id, title, exc_type, due_date').eq('status', 'open').order('due_date').limit(500);
    if (error) throw error;
    return ((data ?? []) as any[]).map((x) => ({ label: x.title, sub: x.exc_type, href: '/app/shipments/exceptions', when: x.due_date }));
  }, [] as CRow[]);
  // PO milestones late or expected after ROS (0095); ROS = earliest open line ROS of the order.
  const mil = safe(async () => {
    const { data: pol, error } = await s.from('v_po_lines').select('po_id, ros_date').eq('po_status', 'approved').eq('deleted', false).not('ros_date', 'is', null).gt('open_qty', 0);
    if (error) throw error;
    const ros = new Map<string, string>();
    for (const l of (pol ?? []) as any[]) if (!ros.has(l.po_id) || l.ros_date < ros.get(l.po_id)!) ros.set(l.po_id, l.ros_date);
    return milestoneRows(s, today, ros);
  }, [] as CRow[]);
  const [L, V, R, B, F, S, Q, E, M] = await Promise.all([late, vendors, risks, bonds, fx, stock, qc, exc, mil]);
  const extra: CQuestion[] = [
    ...(M.error ? [] : [{ key: 'milestones', tone: 'danger' as const, title: tx('Late milestone'), why: tx('Expected date passed without an actual date, or the forecast is later than ROS.'), rows: M.v }]),
    ...(Q.error ? [] : [{ key: 'qc', tone: 'warn' as const, title: tx('Stock on QC hold'), why: tx('Received stock waiting for a quality decision; it cannot be issued yet.'), rows: Q.v }]),
    ...(E.error ? [] : [{ key: 'exc', tone: 'warn' as const, title: tx('Open shipment exceptions'), why: tx('Delays, damage, shortages and other shipment problems not closed yet.'), rows: E.v }]),
  ];
  return [
    { key: 'late', tone: 'danger', title: tx('Late or will miss ROS'), why: tx('Packages whose expected delivery is after the required-on-site date, or whose procurement float is already negative.'), rows: L.v, error: L.error },
    { key: 'vendors', tone: 'warn', title: tx('Vendors below their scorecard band'), why: tx('Active vendors whose weighted scorecard is under the approved band (watch).'), rows: V.v, error: V.error },
    { key: 'risks', tone: 'warn', title: tx('Supply risks overdue for review'), why: tx('Open risks in the register whose review date has passed.'), rows: R.v, error: R.error },
    { key: 'money', tone: 'info', title: tx('Bonds expiring ≤ 30 days · FX exposure'), why: tx('Bonds and guarantees to extend, release or call; open commitments in a currency other than the project currency.'), rows: B.v, error: B.error || F.error, extra: tx('FX exposure: {a} TRY', { a: Math.round(F.v).toLocaleString() }) },
    { key: 'stock', tone: 'warn', title: tx('Stock below reorder point'), why: tx('Minimum stock items where on hand + on the way + requested is below the reorder point.'), rows: S.v, error: S.error },
    ...extra,
  ];
}
