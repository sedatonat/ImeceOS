import type { SupabaseClient } from '@supabase/supabase-js';
import { rateFn, under } from '@/lib/cost';
import { tx, L, uiLocale } from './tx';
import { fetchAll } from './fetch-all';

/**
 * Cost & Finance calculation engine (Board 46). The Procore Standard Budget column chain applied to the WPS:
 * A original · B budget change · C approved client change · D revised = A+B+C · E pending budget change · F projected budget = D+E
 * G commitment · H direct cost · I pending cost change · J projected cost = G+H+I · K actual
 * L FTC (by forecast method) · M EAC = J+L · N projected over/under = F−M. Amounts are in the selected currency (project · company reporting · TRY), at the latest rate.
 */

export const COST_TYPES: [string, string][] = L([['LAB', 'Labour'], ['MAT', 'Material'], ['EQP', 'Equipment'], ['SUB', 'Subcontractor'], ['SRV', 'Services'], ['OVH', 'Overhead'], ['OTH', 'Other']]);
export const ctName = (c?: string | null) => COST_TYPES.find((x) => x[0] === c)?.[1] ?? '—';
/** Cost type from the PO type: SC subcontractor, SO service, otherwise material (C-02). */
export const ctFromPo = (poType?: string | null, own?: string | null) => own || (poType === 'SC' ? 'SUB' : poType === 'SO' ? 'SRV' : 'MAT');

export const METHODS: [string, string, string][] = L([
  ['auto', 'Automatic', 'FTC = projected budget − projected cost (at least 0)'],
  ['committed', 'Commitment', 'Remaining work is committed; FTC = 0, EAC = projected cost'],
  ['performance', 'Performance', 'EAC = actual ÷ physical completion %'],
  ['manual_etc', 'Manual ETC', 'Enter the remaining cost by hand'],
  ['manual_eac', 'Manual EAC', 'Enter the cost at completion by hand'],
]);
export const CURVES: [string, string][] = L([['linear', 'Linear'], ['front', 'Front-loaded'], ['back', 'Back-loaded'], ['bell', 'Bell'], ['manual', 'Manual']]);

export type Leaf = { ob: number; bc: number; aco: number; pbc: number; com: number; dc: number; pcc: number; act: number };
export type Fc = { wps_code: string; method: string; pct_complete: number | null; manual_value: number | null; curve: string; start_month: string | null; end_month: string | null; spread: Record<string, number>; note: string | null; legacy?: boolean };
export type Row = Leaf & { code: string; name: string; depth: number; rb: number; pb: number; pc: number; ftc: number; eac: number; over: number; method?: string };

const z = (): Leaf => ({ ob: 0, bc: 0, aco: 0, pbc: 0, com: 0, dc: 0, pcc: 0, act: 0 });
export const ym = (d?: string | Date | null) => (d ? (typeof d === 'string' ? d.slice(0, 7) : d.toISOString().slice(0, 7)) : null);
export const thisMonth = () => new Date().toISOString().slice(0, 7);
export function addMonths(m: string, n: number) { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); }
export function monthRange(a: string, b: string) { const out: string[] = []; let m = a; for (let i = 0; m <= b && i < 240; i++) { out.push(m); m = addMonths(m, 1); } return out; }
export const monthLabel = (m: string) => { const [y, mo] = m.split('-'); return `${new Date(Date.UTC(2000, Number(mo) - 1, 1)).toLocaleDateString(uiLocale() === 'tr-TR' ? 'tr-TR' : 'en-US', { month: 'short', timeZone: 'UTC' })} ${y.slice(2)}`; };

/** Spreads an amount over months along a curve (Procore Advanced Forecasting curves). */
export function spread(total: number, months: string[], curve: string, manual?: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  if (!months.length) return out;
  if (curve === 'manual' && manual) { for (const m of months) out[m] = Number(manual[m] ?? 0); return out; }
  const n = months.length;
  const w = months.map((_, i) => curve === 'front' ? n - i : curve === 'back' ? i + 1 : curve === 'bell' ? Math.sin((Math.PI * (i + 0.5)) / n) : 1);
  const s = w.reduce((a, b) => a + b, 0) || 1;
  months.forEach((m, i) => { out[m] = (total * w[i]) / s; });
  return out;
}

/** FTC for a WPS row (C-07). */
export function ftcOf(l: Leaf, fc?: Fc | null) {
  const pb = l.ob + l.bc + l.aco + l.pbc, pc = l.com + l.dc + l.pcc;
  const auto = Math.max(pb - pc, 0);
  if (!fc) return auto;
  const v = Number(fc.manual_value ?? 0);
  switch (fc.method) {
    case 'committed': return 0;
    case 'performance': { const p = Number(fc.pct_complete ?? 0); return p > 0 ? Math.max(l.act / (p / 100) - pc, 0) : auto; }
    case 'manual_etc': return Math.max(v, 0);
    case 'manual_eac': return Math.max(v - pc, 0);
    default: return auto;
  }
}

export async function loadProjects(supabase: SupabaseClient, p?: string) {
  const { data: projects } = await supabase.from('projects').select('id, job_no, name').order('job_no');
  const pid = p ?? projects?.[0]?.id ?? '';
  const project = projects?.find((x) => x.id === pid) ?? null;
  return { projects: projects ?? [], pid, project };
}

/** Reads all cost sources of the project and totals them per WPS leaf. With ct, only that cost type. */
/** Currency choice (C-17): project currency (default), company reporting currency or TRY. */
export async function resolveCur(supabase: SupabaseClient, pid: string, pb?: string | null, kur?: string | null) {
  const [{ data: st }, { data: co }] = await Promise.all([
    supabase.from('fin_settings').select('currency').eq('project_id', pid).maybeSingle(),
    supabase.from('fin_company_settings').select('*').maybeSingle(),
  ]);
  const projectCur = st?.currency || 'TRY', companyCur = co?.reporting_currency || 'EUR';
  const cur = pb === 'firma' ? companyCur : pb === 'TRY' ? 'TRY' : projectCur;
  // C-20: rate method for closed period / snapshot figures; company default when not chosen
  const fxMode = kur === 'donem' ? 'period' : kur === 'guncel' ? 'current' : (co?.fx_mode === 'period' ? 'period' : 'current');
  return { cur, projectCur, companyCur, pb: pb === 'firma' || pb === 'TRY' ? pb : 'proje', fxMode, kur: fxMode === 'period' ? 'donem' : 'guncel' };
}
const monthEnd = (period: string) => { const [y, m] = period.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
/** Converts a stored TRY-based period figure to the target: with method 'period' at the period-end rate (or the last one before it), otherwise at today's rate (C-20). */
export async function fxHistory(supabase: SupabaseClient, cur: string, mode: string) {
  const now = await fxTo(supabase, cur);
  if (mode !== 'period' || cur === 'TRY') return { at: (v: number, _p?: string | null) => now.fromTry(v), note: mode === 'period' ? tx('period-end rate') : tx("today's rate") };
  const { data } = await supabase.from('exchange_rates').select('rate_try, rate_date').eq('currency', cur).order('rate_date', { ascending: true });
  const rows = (data ?? []).map((r) => ({ d: String(r.rate_date), v: Number(r.rate_try) })).filter((r) => r.v > 0);
  const rateAt = (d: string) => { let x: number | null = null; for (const r of rows) { if (r.d <= d) x = r.v; else break; } return x ?? rows[0]?.v ?? null; };
  return { at: (v: number, p?: string | null) => { const k = p ? rateAt(monthEnd(p)) : null; return k ? v / k : now.fromTry(v); }, note: tx('period-end rate') };
}
/** Converter to the target currency: source → TRY → target (latest rates). Falls back to TRY when the target has no rate. */
export async function fxTo(supabase: SupabaseClient, cur?: string | null) {
  const base = await rateFn(supabase);
  const t = !cur || cur === 'TRY' ? 1 : base(cur);
  const used = t ? (cur || 'TRY') : 'TRY';
  const k = t || 1;
  return { rate: (c?: string | null) => base(c) / k, fromTry: (v: number) => v / k, cur: used, missing: !t };
}

type Rows = { data: any[] | null };
type CostRead = Record<'nodes' | 'bl' | 'bcl' | 'pcol' | 'pol' | 'ccol' | 'dcs' | 'inv' | 'fcs' | 'legacy' | 'hks' | 'hkl', Rows>;

export async function loadCost(supabase: SupabaseClient, pid: string, ct?: string | null, cur?: string | null) {
  const fx = await fxTo(supabase, cur);
  const [nodes, bl, bcl, pcol, pol, ccol, dcs, inv, fcs, legacy] = await Promise.all([
    supabase.from('wps_nodes').select('code, name').order('code'),
    fetchAll(() => supabase.from('budget_lines').select('id, wps_code, cost_type, original_amount, approved_changes, currency, description').eq('project_id', pid)),
    fetchAll(() => supabase.from('fin_budget_change_lines').select('wps_code, cost_type, amount, fin_budget_changes!inner(status, project_id, number)').eq('fin_budget_changes.project_id', pid)),
    fetchAll(() => supabase.from('fin_prime_co_lines').select('wps_code, cost_type, cost_amount, revenue_amount, fin_prime_cos!inner(status, project_id, number)').eq('fin_prime_cos.project_id', pid)),
    fetchAll(() => supabase.from('po_lines_r').select('id, po_id, wps_code, cost_type, qty, unit_price, po!inner(status, currency, po_type, project_id, number, title)').eq('po.project_id', pid).eq('deleted', false)),
    fetchAll(() => supabase.from('fin_commitment_co_lines').select('wps_code, cost_type, amount, fin_commitment_cos!inner(status, project_id, po_id, number, po(currency, po_type))').eq('fin_commitment_cos.project_id', pid)),
    fetchAll(() => supabase.from('fin_direct_costs').select('wps_code, cost_type, amount, currency, status, cost_date').eq('project_id', pid)),
    fetchAll(() => supabase.from('invoice_lines').select('qty, unit_price, wps_code, po_line_id, invoices!inner(status, currency, project_id, invoice_date)').in('invoices.status', ['approved', 'paid']).eq('invoices.project_id', pid)),
    supabase.from('fin_forecast').select('*').eq('project_id', pid),
    supabase.from('cost_forecasts').select('wps_code, etc_amount, created_at').eq('project_id', pid).order('created_at', { ascending: false }),
  ]);
  const poIds = Array.from(new Set((pol.data ?? []).map((l: any) => l.po_id)));
  const [hks, hkl] = await Promise.all([
    poIds.length ? supabase.from('hakedis').select('id, po_id, period_no, period_end, status').in('po_id', poIds).in('status', ['approved', 'paid']) : Promise.resolve({ data: [] as any[] }),
    poIds.length ? fetchAll(() => supabase.from('v_hakedis_lines').select('id, hakedis_id, po_id, po_line_id, period_no, cum_qty, prev_qty, unit_price, wps_code').in('po_id', poIds)) : Promise.resolve({ data: [] as any[] }),
  ]);
  return buildCost({ nodes, bl, bcl, pcol, pol, ccol, dcs, inv, fcs, legacy, hks, hkl }, fx, ct);
}

/** loadCost for several projects: every table is read once and divided by project, instead of about 15 requests per project. */
export async function loadCosts(supabase: SupabaseClient, pids: string[], cur?: string | null): Promise<Map<string, CostData>> {
  if (!pids.length) return new Map();
  const fx = await fxTo(supabase, cur);
  const [nodes, bl, bcl, pcol, pol, ccol, dcs, inv, fcs, legacy, hks, hkl] = await Promise.all([
    supabase.from('wps_nodes').select('code, name').order('code'),
    fetchAll(() => supabase.from('budget_lines').select('id, project_id, wps_code, cost_type, original_amount, approved_changes, currency, description').in('project_id', pids)),
    fetchAll(() => supabase.from('fin_budget_change_lines').select('wps_code, cost_type, amount, fin_budget_changes!inner(status, project_id, number)').in('fin_budget_changes.project_id', pids)),
    fetchAll(() => supabase.from('fin_prime_co_lines').select('wps_code, cost_type, cost_amount, revenue_amount, fin_prime_cos!inner(status, project_id, number)').in('fin_prime_cos.project_id', pids)),
    fetchAll(() => supabase.from('po_lines_r').select('id, po_id, wps_code, cost_type, qty, unit_price, po!inner(status, currency, po_type, project_id, number, title)').in('po.project_id', pids).eq('deleted', false)),
    fetchAll(() => supabase.from('fin_commitment_co_lines').select('wps_code, cost_type, amount, fin_commitment_cos!inner(status, project_id, po_id, number, po(currency, po_type))').in('fin_commitment_cos.project_id', pids)),
    fetchAll(() => supabase.from('fin_direct_costs').select('project_id, wps_code, cost_type, amount, currency, status, cost_date').in('project_id', pids)),
    fetchAll(() => supabase.from('invoice_lines').select('qty, unit_price, wps_code, po_line_id, invoices!inner(status, currency, project_id, invoice_date)').in('invoices.status', ['approved', 'paid']).in('invoices.project_id', pids)),
    fetchAll(() => supabase.from('fin_forecast').select('*').in('project_id', pids).order('project_id'), 'wps_code'), // no id column: the key is project + WPS
    fetchAll(() => supabase.from('cost_forecasts').select('project_id, wps_code, etc_amount, created_at').in('project_id', pids)),
    fetchAll(() => supabase.from('hakedis').select('id, po_id, period_no, period_end, status').in('status', ['approved', 'paid'])),
    fetchAll(() => supabase.from('v_hakedis_lines').select('id, hakedis_id, po_id, po_line_id, period_no, cum_qty, prev_qty, unit_price, wps_code')),
  ]);
  for (const r of [nodes, bl, bcl, pcol, pol, ccol, dcs, inv, fcs, legacy, hks, hkl]) if (r.error) throw new Error(r.error.message); // no figures from half the rows
  legacy.data.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const split = (rows: any[], of: (r: any) => string | undefined) => {
    const m = new Map<string | undefined, any[]>();
    for (const r of rows) { const k = of(r); const l = m.get(k); if (l) l.push(r); else m.set(k, [r]); }
    return (pid: string): Rows => ({ data: m.get(pid) ?? [] });
  };
  const own = (r: any) => r.project_id;
  const poProject = new Map<string, string>(pol.data.map((l: any) => [l.po_id, l.po?.project_id])); // as in loadCost: only orders that have lines
  const ofPo = (r: any) => poProject.get(r.po_id);
  const S = {
    bl: split(bl.data, own), bcl: split(bcl.data, (r) => r.fin_budget_changes?.project_id), pcol: split(pcol.data, (r) => r.fin_prime_cos?.project_id),
    pol: split(pol.data, (r) => r.po?.project_id), ccol: split(ccol.data, (r) => r.fin_commitment_cos?.project_id), dcs: split(dcs.data, own),
    inv: split(inv.data, (r) => r.invoices?.project_id), fcs: split(fcs.data, own), legacy: split(legacy.data, own), hks: split(hks.data, ofPo), hkl: split(hkl.data, ofPo),
  };
  return new Map(pids.map((pid) => [pid, buildCost({
    nodes, bl: S.bl(pid), bcl: S.bcl(pid), pcol: S.pcol(pid), pol: S.pol(pid), ccol: S.ccol(pid), dcs: S.dcs(pid),
    inv: S.inv(pid), fcs: S.fcs(pid), legacy: S.legacy(pid), hks: S.hks(pid), hkl: S.hkl(pid),
  }, fx)]));
}

/** The cost rules themselves, on rows already read. */
function buildCost({ nodes, bl, bcl, pcol, pol, ccol, dcs, inv, fcs, legacy, hks, hkl }: CostRead, fx: Awaited<ReturnType<typeof fxTo>>, ct?: string | null) {
  const rate = fx.rate;
  const poLines = (pol.data ?? []) as any[];

  const lineType = new Map<string, string>(), lineWps = new Map<string, string | null>(), poCur = new Map<string, string>();
  for (const l of poLines) { lineType.set(l.id, ctFromPo(l.po?.po_type, l.cost_type)); lineWps.set(l.id, l.wps_code); poCur.set(l.po_id, l.po?.currency); }
  const ok = (t?: string | null) => !ct || (t ?? 'OTH') === ct;
  const leaf: Record<string, Leaf> = {};
  const monthly: Record<string, number> = {};
  const add = (w: string | null | undefined, k: keyof Leaf, v: number) => { const key = w || '(WPS yok)'; (leaf[key] ??= z())[k] += v; };
  const addM = (m: string | null, v: number) => { if (m) monthly[m] = (monthly[m] ?? 0) + v; };

  for (const b of bl.data ?? []) if (ok(b.cost_type)) { const r = rate(b.currency); add(b.wps_code, 'ob', Number(b.original_amount) * r); add(b.wps_code, 'bc', Number(b.approved_changes ?? 0) * r); }
  for (const l of (bcl.data ?? []) as any[]) if (ok(l.cost_type)) { const s = l.fin_budget_changes?.status; if (s === 'approved') add(l.wps_code, 'bc', Number(l.amount)); else if (s === 'pending') add(l.wps_code, 'pbc', Number(l.amount)); }
  for (const l of (pcol.data ?? []) as any[]) if (ok(l.cost_type)) { const s = l.fin_prime_cos?.status; if (s === 'approved') add(l.wps_code, 'aco', Number(l.cost_amount)); else if (s === 'submitted' || s === 'pending') add(l.wps_code, 'pbc', Number(l.cost_amount)); }
  for (const l of poLines) if (ok(lineType.get(l.id))) { const v = Number(l.qty) * Number(l.unit_price) * rate(l.po?.currency); if (l.po?.status === 'approved' || l.po?.status === 'closed') add(l.wps_code, 'com', v); else if (l.po?.status === 'waiting') add(l.wps_code, 'pcc', v); }
  for (const l of (ccol.data ?? []) as any[]) { const t = l.cost_type ?? ctFromPo(l.fin_commitment_cos?.po?.po_type); if (!ok(t)) continue; const v = Number(l.amount) * rate(l.fin_commitment_cos?.po?.currency); const s = l.fin_commitment_cos?.status; if (s === 'approved') add(l.wps_code, 'com', v); else if (s === 'pending') add(l.wps_code, 'pcc', v); }
  for (const d of dcs.data ?? []) if (d.status === 'approved' && ok(d.cost_type)) { const v = Number(d.amount) * rate(d.currency); add(d.wps_code, 'dc', v); add(d.wps_code, 'act', v); addM(ym(d.cost_date), v); }
  // actual: for contracts with progress payments, the cumulative of the last approved one; otherwise approved invoices (C-05)
  const lastHk = new Map<string, any>();
  for (const h of (hks.data ?? []) as any[]) if (!lastHk.has(h.po_id) || lastHk.get(h.po_id).period_no < h.period_no) lastHk.set(h.po_id, h);
  const hkMonth = new Map<string, string | null>((hks.data ?? []).map((h: any) => [h.id, ym(h.period_end)]));
  const linePo = new Map<string, string>(poLines.map((l) => [l.id, l.po_id]));
  for (const l of (inv.data ?? []) as any[]) {
    const po = linePo.get(l.po_line_id);
    if (po && lastHk.has(po)) continue;
    const t = l.po_line_id ? lineType.get(l.po_line_id) : 'MAT'; if (!ok(t)) continue;
    const v = Number(l.qty) * Number(l.unit_price) * rate(l.invoices?.currency);
    add(l.wps_code ?? lineWps.get(l.po_line_id), 'act', v); addM(ym(l.invoices?.invoice_date), v);
  }
  for (const l of (hkl.data ?? []) as any[]) {
    if (!ok(lineType.get(l.po_line_id))) continue;
    const r = rate(poCur.get(l.po_id));
    const h = lastHk.get(l.po_id); if (h && h.id === l.hakedis_id) add(l.wps_code, 'act', Number(l.cum_qty) * Number(l.unit_price) * r);
    if (hkMonth.has(l.hakedis_id)) addM(hkMonth.get(l.hakedis_id)!, (Number(l.cum_qty) - Number(l.prev_qty)) * Number(l.unit_price) * r);
  }

  // forecast: fin_forecast; otherwise the old cost_forecasts record counts as a manual ETC
  const fc = new Map<string, Fc>();
  for (const f of (fcs.data ?? []) as any[]) fc.set(f.wps_code, { ...f, spread: f.spread ?? {} });
  for (const f of legacy.data ?? []) if (!fc.has(f.wps_code)) fc.set(f.wps_code, { wps_code: f.wps_code, method: 'manual_etc', manual_value: Number(f.etc_amount), pct_complete: null, curve: 'linear', start_month: null, end_month: null, spread: {}, note: tx('Old ETC record'), legacy: true });
  for (const k of Array.from(fc.keys())) leaf[k] ??= z();

  const name = new Map<string, string>((nodes.data ?? []).map((n) => [n.code, n.name]));
  const codes = Array.from(new Set([...(nodes.data ?? []).map((n) => n.code), ...Object.keys(leaf)])).sort();
  return { leaf, fc, name, codes, monthly, rate, poLines, cur: fx.cur, fxMissing: fx.missing, fromTry: fx.fromTry };
}

export type CostData = ReturnType<typeof buildCost>;

/** Rolls the leaves up the WPS hierarchy. depth: deepest level to show. */
export function rollup(d: CostData, depth = 9): Row[] {
  const keys = Object.keys(d.leaf);
  const lf = new Map(keys.map((k) => { const l = d.leaf[k]; const ftc = ftcOf(l, d.fc.get(k)); return [k, { ...l, ftc }]; }));
  return d.codes.filter((c) => c.split('.').length <= depth).map((c) => {
    const s = { ...z(), ftc: 0 };
    for (const k of keys) if (k === c || under(k, c)) { const v = lf.get(k)!; (Object.keys(s) as (keyof typeof s)[]).forEach((x) => { s[x] += v[x]; }); }
    const rb = s.ob + s.bc + s.aco, pb = rb + s.pbc, pc = s.com + s.dc + s.pcc, eac = pc + s.ftc;
    return { code: c, name: d.name.get(c) ?? '', depth: c === '(WPS yok)' ? 0 : c.split('.').length - 1, ...s, rb, pb, pc, eac, over: pb - eac, method: d.fc.get(c)?.method };
  }).filter((r) => r.ob || r.bc || r.aco || r.pbc || r.com || r.dc || r.pcc || r.act || r.ftc);
}

/** Total of the top-level rows (those not under another row). */
export function totals(rows: Row[]) {
  const top = rows.filter((r) => !rows.some((o) => o.code !== r.code && under(r.code, o.code)));
  const T = { ob: 0, bc: 0, aco: 0, pbc: 0, rb: 0, pb: 0, com: 0, dc: 0, pcc: 0, pc: 0, act: 0, ftc: 0, eac: 0, over: 0 };
  for (const r of top) (Object.keys(T) as (keyof typeof T)[]).forEach((k) => { T[k] += r[k]; });
  return T;
}

/** Forecast rows per leaf: the default spread runs from this month to +11. */
export function leafRows(d: CostData) {
  return Object.keys(d.leaf).sort().map((k) => {
    const l = d.leaf[k]; const f = d.fc.get(k) ?? null;
    const rb = l.ob + l.bc + l.aco, pb = rb + l.pbc, pc = l.com + l.dc + l.pcc, ftc = ftcOf(l, f);
    return { code: k, name: d.name.get(k) ?? '', ...l, rb, pb, pc, ftc, eac: pc + ftc, over: pb - pc - ftc, fc: f };
  });
}

/** S-curve: baseline (revised budget spread), cumulative actual, forecast (actual + FTC spread). */
export function sCurve(d: CostData) {
  const now = thisMonth();
  const rows = leafRows(d);
  const firstAct = Object.keys(d.monthly).sort()[0];
  const starts = rows.map((r) => r.fc?.start_month).filter(Boolean) as string[];
  const ends = rows.map((r) => r.fc?.end_month).filter(Boolean) as string[];
  const from = [firstAct, ...starts, addMonths(now, -6)].filter(Boolean).sort()[0]!;
  const to = [...ends, addMonths(now, 12)].sort().reverse()[0]!;
  const months = monthRange(from, to);
  const base: Record<string, number> = {}, fut: Record<string, number> = {};
  for (const r of rows) {
    const s = r.fc?.start_month ?? from, e = r.fc?.end_month ?? addMonths(now, 11);
    const b = spread(r.rb, monthRange(s, e < s ? s : e), r.fc?.curve === 'manual' ? 'linear' : r.fc?.curve ?? 'linear');
    for (const [m, v] of Object.entries(b)) base[m] = (base[m] ?? 0) + v;
    const fs = s > now ? s : now; const fe = e < fs ? fs : e;
    const f = spread(r.ftc, monthRange(fs, fe), r.fc?.curve ?? 'linear', r.fc?.spread);
    for (const [m, v] of Object.entries(f)) fut[m] = (fut[m] ?? 0) + v;
  }
  let cb = 0, ca = 0, cf = 0;
  return months.map((m) => {
    cb += base[m] ?? 0;
    if (m <= now) ca += d.monthly[m] ?? 0;
    cf = (m <= now ? ca : cf) + (fut[m] ?? 0);
    return { m, base: cb, actual: m <= now ? ca : null, forecast: cf, monthBase: base[m] ?? 0, monthFc: (m <= now ? d.monthly[m] ?? 0 : 0) + (fut[m] ?? 0) };
  });
}

/** Client contract, progress payments and WIP (C-10, C-11). */
export async function loadRevenue(supabase: SupabaseClient, pid: string, cur?: string | null) {
  const rate = (await fxTo(supabase, cur)).rate;
  const { data: contracts } = await supabase.from('fin_prime_contracts').select('*').eq('project_id', pid).order('number');
  const ids = (contracts ?? []).map((c) => c.id);
  const [sov, cos, bills] = await Promise.all([
    ids.length ? supabase.from('fin_prime_sov').select('*').in('contract_id', ids).order('sort').order('code') : Promise.resolve({ data: [] as any[] }),
    supabase.from('fin_prime_cos').select('id, contract_id, number, title, status, created_at, approved_at, event_id, fin_prime_co_lines(revenue_amount, cost_amount, wps_code)').eq('project_id', pid).order('number'),
    ids.length ? supabase.from('fin_client_billings').select('*, fin_client_billing_lines(sov_id, cum_pct)').in('contract_id', ids).order('period_no') : Promise.resolve({ data: [] as any[] }),
  ]);
  const kcur = new Map((contracts ?? []).map((c) => [c.id, c.currency as string]));
  const R = (cid: string) => rate(kcur.get(cid));
  const coSum = (c: any, k: 'revenue_amount' | 'cost_amount') => (c.fin_prime_co_lines ?? []).reduce((a: number, l: any) => a + Number(l[k]), 0);
  const original = (sov.data ?? []).filter((s: any) => !s.co_id).reduce((a: number, s: any) => a + Number(s.amount) * R(s.contract_id), 0);
  const approvedCo = (cos.data ?? []).filter((c: any) => c.status === 'approved').reduce((a: number, c: any) => a + coSum(c, 'revenue_amount') * R(c.contract_id), 0);
  const pendingCo = (cos.data ?? []).filter((c: any) => ['submitted', 'pending'].includes(c.status)).reduce((a: number, c: any) => a + coSum(c, 'revenue_amount') * R(c.contract_id), 0);
  const sovAmt = new Map((sov.data ?? []).map((s: any) => [s.id, Number(s.amount)]));
  const gross = (b: any) => (b.fin_client_billing_lines ?? []).reduce((a: number, l: any) => a + (sovAmt.get(l.sov_id) ?? 0) * Number(l.cum_pct) / 100, 0);
  let billed = 0, received = 0, escalation = 0, billedAt: string | null = null;
  for (const c of contracts ?? []) {
    const bs = (bills.data ?? []).filter((b: any) => b.contract_id === c.id && ['certified', 'paid'].includes(b.status));
    const last = bs.sort((a: any, b: any) => b.period_no - a.period_no)[0];
    if (last) { billed += gross(last) * R(c.id); billedAt = last.period_end; }
    escalation += bs.reduce((a: number, b: any) => a + Number(b.escalation_amount ?? 0), 0) * R(c.id);
    received += bs.filter((b: any) => b.status === 'paid').reduce((a: number, b: any) => a + Number(b.paid_amount ?? b.certified_amount ?? 0), 0) * R(c.id);
  }
  return { contracts: contracts ?? [], sov: sov.data ?? [], cos: cos.data ?? [], bills: bills.data ?? [], original, approvedCo, pendingCo, escalation, revised: original + approvedCo + escalation, projectedRevenue: original + approvedCo + escalation + pendingCo, billed: billed + escalation, billedWork: billed, billedAt, received, gross, coSum };
}

/** WIP: completion % (cost-to-cost), earned revenue, over/under billing, projected margin. */
export function wip(T: { act: number; eac: number }, rev: { revised: number; billed: number }) {
  const pct = T.eac > 0 ? Math.min(T.act / T.eac, 1) : 0;
  const earned = rev.revised * pct;
  const margin = rev.revised - T.eac;
  return { pct, earned, overUnder: rev.billed - earned, margin, marginPct: rev.revised ? margin / rev.revised : 0, profitToDate: earned - T.act };
}

/** Progress payment options from the contract: withholding tax % and VAT withholding ratio (C-16, C-19). */
export const billingOpts = (k: any) => ({ withholdingPct: k?.withholding_enabled ? Number(k.withholding_pct) : 0, vatWhRatio: k?.vat_wh_enabled && Number(k.vat_wh_den) ? Number(k.vat_wh_num) / Number(k.vat_wh_den) : 0 });

/** Price escalation (C-16): F = An × B × (Pn − 1), Pn = Σ weight × (period index ÷ base index). */
export type EscW = { code: string; name: string; weight: number; base: number };
export function escalationCalc(periodGross: number, b: number, weights: EscW[], indices: Record<string, number>) {
  const ok = weights.length > 0 && weights.every((w) => Number(w.base) > 0 && Number(indices?.[w.code]) > 0);
  if (!ok) return { pn: null as number | null, amount: 0, ok: false };
  const pn = weights.reduce((a, w) => a + Number(w.weight) * (Number(indices[w.code]) / Number(w.base)), 0);
  return { pn, amount: periodGross * Number(b) * (pn - 1), ok: true };
}

/** Client progress payment: cumulative % × SOV amount; this period = cumulative − previous.
 *  Base = this period's work + escalation; retention and withholding tax come off the base; VAT is on (base − advance recovery). */
export function billingCalc(lines: { amount: number; cum_pct: number; prev_pct: number }[], b: { retention_pct: number; vat_pct: number; advance_recovery: number; other_deductions: number; escalation_amount?: number | null }, opt: { withholdingPct?: number; vatWhRatio?: number } = {}) {
  const cumGross = lines.reduce((a, l) => a + (l.amount * l.cum_pct) / 100, 0);
  const prevGross = lines.reduce((a, l) => a + (l.amount * l.prev_pct) / 100, 0);
  const periodGross = cumGross - prevGross;
  const escalation = Number(b.escalation_amount ?? 0);
  const base = periodGross + escalation;
  const retention = (base * Number(b.retention_pct)) / 100;
  const withholding = (base * Number(opt.withholdingPct ?? 0)) / 100;
  const vat = ((base - Number(b.advance_recovery)) * Number(b.vat_pct)) / 100;
  const vatWithheld = vat * Number(opt.vatWhRatio ?? 0);   // C-19: VAT withholding (the client pays it to the tax office)
  const payable = base - retention - withholding - Number(b.advance_recovery) - Number(b.other_deductions) + vat - vatWithheld;
  return { cumGross, prevGross, periodGross, escalation, base, retention, withholding, vat, vatWithheld, payable, retentionCum: (cumGross * Number(b.retention_pct)) / 100 };
}

export const STATUS_TR: Record<string, string> = L({
  draft: 'Draft', pending: 'Pending approval', submitted: 'Submitted to client', approved: 'Approved', rejected: 'Rejected', void: 'Canceled',
  open: 'Open', closed: 'Closed', certified: 'Approved (certified)', paid: 'Collected', waiting: 'Pending approval',
});
export const SCOPE_TR: Record<string, string> = L({ in: 'In scope', out: 'Out of scope', tbd: 'Undetermined' });
export const ORIGIN_TR: Record<string, string> = L({ RFI: 'Request for information (RFI)', SI: 'Site instruction', NCR: 'Nonconformance (NCR)', VOR: 'Variation order request (VOR)', DESIGN: 'Design change', SITE: 'Site condition', CLIENT: 'Client request', OTHER: 'Other' });
export const CE_TYPE_TR: Record<string, string> = L({ owner_change: 'Client change', allowance: 'Allowance', contingency: 'Contingency', transfer: 'Internal transfer', cost_only: 'Cost only' });
export const BCH_KIND_TR: Record<string, string> = L({ transfer: 'Transfer (total 0)', contingency: 'Contingency drawdown', scope: 'Scope change', other: 'Other' });
export const DC_TYPE_TR: Record<string, string> = L({ PAYROLL: 'Payroll / labour (from accounting)', EXPENSE: 'Expense', PETTY: 'Petty cash', EQUIP: 'Internal equipment hire', JOURNAL: 'Journal adjustment', OTHER: 'Other' });
// Only the label is translated: L() would also translate the 'cost' / 'value' side codes.
const adj = (label: string, sign: 1 | -1, side: 'cost' | 'value') =>
  Object.defineProperty<[string, 1 | -1, 'cost' | 'value']>([label, sign, side], 0, { get: () => tx(label), enumerable: true });
export const ADJ_TR: Record<string, [string, 1 | -1, 'cost' | 'value']> = {
  ACCRUAL: adj('Accrual (cost not yet invoiced)', 1, 'cost'), PROVISION: adj('Provision (future loss / risk)', 1, 'cost'), PREPAY: adj('Prepayment (not yet a cost)', -1, 'cost'),
  UNCERT_VALUE: adj('Uncertified work value', 1, 'value'), OVERMEASURE: adj('Over-measurement', -1, 'value'), VAR_VALUE: adj('Unapproved variation value', 1, 'value'),
};
