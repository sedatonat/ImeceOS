// Report builder: the record types a user can report on, and the choices kept in the address bar or in a saved report.
// The views are rb_* (migration 0130); totals come from the database function rb_summary.
import type { SupabaseClient } from '@supabase/supabase-js';
import { runGrid, cellText, type Col, type GridDef } from './grid';
import { MR_STATUS, PO_STATUS, PO_TYPE, MAT_TYPE, BIDDING } from './grids';
import { SEVERITY, CATEGORY, STAGES } from './ncr';
import { PUNCH_STATUS } from './qaqc';
import { ORIGIN_TR, CE_TYPE_TR } from './finance';
import { OWNERSHIP } from './equipment';
import { regByKey } from './registers';
import { parseNumber, plainNumber } from './number';
import { tx, L, uiLocale } from './tx';
import { fmtDay } from './format';

type O = [string, string][];
export type RCol = Col & { money?: true };
export type Source = { key: string; title: string; about: string; columns: RCol[]; date: string; cols: string[]; by: string; sum: string[]; currency?: string };

const t = (key: string, label: string, more: Partial<Col> = {}): RCol => ({ key, label, ...more });
const d = (key: string, label: string): RCol => ({ key, label, type: 'date' });
const n = (key: string, label: string, digits = 2): RCol => ({ key, label, type: 'num', digits });
const m = (key: string, label: string): RCol => ({ key, label, type: 'num', digits: 2, money: true });
const b = (key: string, label: string): RCol => ({ key, label, type: 'bool' });
const s = (key: string, label: string, options: O): RCol => ({ key, label, type: 'select', options });
const P = t('project_code', 'Project');
const CUR = t('currency', 'Currency');
const V = t('vendor_name', 'Vendor');
/** The labels of a register field, so that the report uses the same words as the screen. */
const reg = (key: string, field: string): O => {
  const r: any = regByKey(key);
  return (r?.status?.key === field ? r.status.flow : r?.fields.find((f: any) => f.key === field)?.options) ?? [];
};
const rec = (o: Record<string, string>): O => Object.keys(o).map((k) => [k, o[k]]);
const OPEN_CLOSED: O = [['open', 'Open'], ['closed', 'Closed']];
const INVOICE: O = [['received', 'Received'], ['matched', 'Matched'], ['exception', 'Exception'], ['approved', 'Approved'], ['paid', 'Paid']];

export const SOURCES: Source[] = L<Source[]>([
  { key: 'rb_orders', title: 'Orders', about: 'One row per order', date: 'opening_date', cols: ['number', 'title', 'project_code', 'vendor_name', 'status', 'opening_date', 'net_total', 'currency'], by: 'vendor_name', sum: ['net_total'], currency: 'currency',
    columns: [t('number', 'No.', { href: '/app/orders/{id}' }), t('title', 'Title'), P, V, s('status', 'Status', PO_STATUS), s('po_type', 'Type', PO_TYPE), d('opening_date', 'Opening Date'), t('opened_by', 'Opened by'), s('bidding_type', 'Bidding type', BIDDING), b('is_blanket', 'Blanket agreement'), t('country', 'Country'), t('city', 'City'), m('net_total', 'Net total'), m('gross_total', 'Total with VAT'), CUR] },
  { key: 'rb_order_lines', title: 'Order line items', about: 'One row per ordered material or service', date: 'ros_date', cols: ['po_number', 'description', 'project_code', 'vendor_name', 'qty', 'unit', 'received_pct', 'amount', 'currency'], by: 'vendor_name', sum: ['amount'], currency: 'currency',
    columns: [t('po_number', 'Order no.', { href: '/app/orders/{po_id}' }), t('description', 'Description'), P, V, s('po_status', 'Order status', PO_STATUS), s('material_type', 'Material type', MAT_TYPE), t('category_name', 'Category'), t('stock_code', 'Stock Code'), t('cost_code', 'Cost code'), t('wps_code', 'WPS'), t('buyer_name', 'Buyer'), t('mr_number', 'Request no.'), d('ros_date', 'Needed on site'), d('current_eta', 'Expected arrival'), n('qty', 'Quantity', 3), t('unit', 'Unit'), n('received_qty', 'Received', 3), n('received_pct', 'Received %', 1), m('unit_price', 'Unit price'), m('amount', 'Amount'), CUR] },
  { key: 'rb_request_lines', title: 'Requisition lines', about: 'One row per requested material or service', date: 'ros_date', cols: ['mr_number', 'description', 'project_code', 'mr_status', 'qty', 'unit', 'ordered_qty', 'ros_date'], by: 'project_code', sum: [], currency: 'currency',
    columns: [t('mr_number', 'Request no.', { href: '/app/requisitions/{mr_id}' }), t('description', 'Description'), P, s('mr_status', 'Status', MR_STATUS), s('material_type', 'Material type', MAT_TYPE), t('category_name', 'Category'), t('stock_code', 'Stock Code'), t('cost_code', 'Cost code'), t('wps_code', 'WPS'), t('originator_name', 'Requested by'), t('buyer_name', 'Buyer'), d('ros_date', 'Needed on site'), n('qty', 'Quantity', 3), t('unit', 'Unit'), n('ordered_qty', 'Ordered', 3), n('rfq_qty', 'In quotation', 3), m('est_unit_price', 'Estimated unit price'), m('est_amount', 'Estimated amount'), CUR] },
  { key: 'rb_invoices', title: 'Invoices', about: 'One row per vendor invoice', date: 'invoice_date', cols: ['invoice_no', 'vendor_name', 'project_code', 'status', 'invoice_date', 'due_date', 'net_amount', 'currency'], by: 'status', sum: ['gross_amount'], currency: 'currency',
    columns: [t('invoice_no', 'Invoice no.', { href: '/app/cost/invoices/{id}' }), V, P, s('status', 'Status', INVOICE), t('po_number', 'Order no.'), d('invoice_date', 'Invoice date'), d('due_date', 'Due date'), d('paid_date', 'Paid on'), m('net_amount', 'Net amount'), m('vat_amount', 'VAT'), m('gross_amount', 'Total with VAT'), CUR] },
  { key: 'rb_payments', title: 'Payments', about: 'One row per payment made', date: 'paid_on', cols: ['paid_on', 'vendor_name', 'project_code', 'kind', 'amount', 'currency'], by: 'paid_on', sum: ['amount'], currency: 'currency',
    columns: [d('paid_on', 'Paid on'), V, P, s('kind', 'Paid against', [['invoice', 'Invoice'], ['progress', 'Progress payment']]), t('invoice_no', 'Invoice no.'), t('period_no', 'Period no.'), t('po_number', 'Order no.'), t('note', 'Notes'), m('amount', 'Amount'), CUR] },
  { key: 'rb_timesheets', title: 'Timesheets', about: 'One row per crew and day', date: 'work_date', cols: ['work_date', 'project_code', 'crew', 'trade', 'vendor_name', 'headcount', 'man_hours'], by: 'project_code', sum: ['man_hours'],
    columns: [d('work_date', 'Date'), P, t('crew', 'Crew'), s('trade', 'Trade', reg('puantaj', 'trade')), t('vendor_name', 'Subcontractor'), t('wps_code', 'WPS'), t('cost_code', 'Cost code'), n('headcount', 'Headcount', 0), n('hours', 'Normal hours / person'), n('overtime_hours', 'Overtime / person'), n('man_hours', 'Man-hours', 0)] },
  { key: 'rb_equipment', title: 'Equipment hours', about: 'One row per machine and day', date: 'work_date', cols: ['work_date', 'code', 'name', 'project_code', 'work_hours', 'standby_hours', 'breakdown_hours', 'fuel_lt'], by: 'project_code', sum: ['work_hours', 'breakdown_hours', 'fuel_lt'],
    columns: [d('work_date', 'Date'), t('code', 'Code', { href: '/app/equipment/assets/{code}' }), t('name', 'Name'), P, t('class_code', 'Class'), s('ownership', 'Ownership', rec(OWNERSHIP)), V, t('operator_name', 'Operator'), t('wps_code', 'WPS'), t('cost_code', 'Cost code'), n('work_hours', 'Working hours', 1), n('standby_hours', 'Standby hours', 1), n('breakdown_hours', 'Breakdown hours', 1), n('fuel_lt', 'Fuel (l)', 0)] },
  { key: 'rb_activities', title: 'Activities of the work programme', about: 'One row per activity', date: 'finish_date', cols: ['code', 'name', 'project_code', 'start_date', 'finish_date', 'progress', 'slip_days'], by: 'project_code', sum: [],
    columns: [t('code', 'Code'), t('name', 'Name'), P, t('schedule_name', 'Programme'), t('wps_code', 'WPS'), t('responsible', 'Responsible'), d('start_date', 'Start'), d('finish_date', 'Finish'), d('bl_finish', 'Planned finish'), n('slip_days', 'Slip (days)', 0), n('duration', 'Duration (days)', 0), n('progress', 'Progress %', 1), b('is_done', 'Finished')] },
  { key: 'rb_ncr', title: 'Nonconformances', about: 'One row per NCR', date: 'opened_on', cols: ['number', 'title', 'project_code', 'severity', 'status', 'vendor_name', 'opened_on', 'open_days'], by: 'vendor_name', sum: [],
    columns: [t('number', 'No.', { href: '/app/site/ncr/{id}' }), t('title', 'Title'), P, s('status', 'Status', STAGES.map((x) => [x.key, x.label])), s('severity', 'Severity', SEVERITY), s('category', 'Category', CATEGORY), t('discipline', 'Discipline'), t('location', 'Location'), V, d('opened_on', 'Opened on'), d('due_date', 'Due date'), d('closed_date', 'Closed on'), n('open_days', 'Days open', 0), b('backcharge', 'Charged to the company')] },
  { key: 'rb_punch', title: 'Punch list', about: 'One row per punch item', date: 'opened_on', cols: ['number', 'title', 'project_code', 'category', 'status', 'vendor_name', 'due_date', 'open_days'], by: 'status', sum: [], currency: 'currency',
    columns: [t('number', 'No.'), t('title', 'Title'), P, s('status', 'Status', Object.keys(PUNCH_STATUS).map((k) => [k, PUNCH_STATUS[k].l])), t('category', 'Category'), t('discipline', 'Discipline'), t('location_text', 'Location'), V, d('opened_on', 'Opened on'), d('due_date', 'Due date'), d('closed_on', 'Closed on'), n('open_days', 'Days open', 0), m('cost_est', 'Estimated cost'), CUR] },
  { key: 'rb_hse', title: 'HSE events', about: 'One row per event', date: 'event_date', cols: ['number', 'event_date', 'project_code', 'event_type', 'severity', 'status', 'lost_days'], by: 'event_type', sum: ['lost_days'],
    columns: [t('number', 'No.'), d('event_date', 'Date'), P, s('event_type', 'Type', reg('isg', 'event_type')), s('severity', 'Potential severity', reg('isg', 'severity')), s('status', 'Status', reg('isg', 'status')), t('location', 'Place'), t('vendor_name', 'Company involved'), t('description', 'Description'), n('injured_count', 'Number injured', 0), n('lost_days', 'Lost days', 0)] },
  { key: 'rb_permits', title: 'Work permits', about: 'One row per permit', date: 'valid_from', cols: ['number', 'permit_type', 'project_code', 'status', 'location', 'valid_from', 'valid_to'], by: 'permit_type', sum: [],
    columns: [t('number', 'No.'), s('permit_type', 'Permit type', reg('izin', 'permit_type')), P, s('status', 'Status', [['open', 'Open'], ['closed', 'Closed'], ['cancelled', 'Cancelled']]), t('location', 'Location'), t('description', 'Description'), t('issuer', 'Issued by'), t('receiver', 'Received by'), d('valid_from', 'Valid from'), d('valid_to', 'Valid until'), d('closed_on', 'Closed on')] },
  { key: 'rb_changes', title: 'Change events', about: 'One row per change', date: 'opened_on', cols: ['number', 'title', 'project_code', 'origin', 'ce_type', 'status', 'opened_on'], by: 'origin', sum: [],
    columns: [t('number', 'No.', { href: '/app/cost/changes/{id}' }), t('title', 'Title'), P, s('origin', 'Origin', rec(ORIGIN_TR)), s('ce_type', 'Type', rec(CE_TYPE_TR)), s('status', 'Status', OPEN_CLOSED), d('aware_date', 'Learned on'), d('notice_due', 'Notice due'), d('notice_date', 'Notice sent'), d('opened_on', 'Opened on'), n('eot_days', 'Extra time asked (days)', 0), n('eot_granted_days', 'Extra time given (days)', 0)] },
]);
export const sourceOf = (key?: string) => SOURCES.find((x) => x.key === key) ?? SOURCES[0];

export const PERIODS: O = L<O>([['all', 'All time'], ['this_month', 'This month'], ['last_month', 'Last month'], ['last_90', 'Last 90 days'], ['this_year', 'This year'], ['last_year', 'Last year'], ['custom', 'Between two dates']]);
export const GRAINS: O = L<O>([['day', 'Daily'], ['month', 'Monthly'], ['quarter', 'Quarterly'], ['year', 'Yearly']]);
export const AGGS: O = L<O>([['sum', 'Total'], ['avg', 'Average'], ['min', 'Smallest'], ['max', 'Largest']]);
const OP_LABEL = L<Record<string, string>>({ cs: 'contains', bw: 'starts with', eq: 'equals', ne: 'not equal to', gt: 'greater than', lt: 'less than', nu: 'is empty', nn: 'is not empty', after: 'after', before: 'before' }, true);
/** The rules that make sense for a column. */
export const opsFor = (c?: Col): O => {
  const keys = c?.type === 'num' ? ['gt', 'lt', 'eq', 'nu', 'nn'] : c?.type === 'date' ? ['gt', 'lt', 'eq', 'nu', 'nn'] : c?.type === 'select' ? ['eq', 'ne', 'nu', 'nn'] : c?.type === 'bool' ? ['eq'] : ['cs', 'bw', 'eq', 'ne', 'nu', 'nn'];
  return keys.map((k) => [k, OP_LABEL[c?.type === 'date' && k === 'gt' ? 'after' : c?.type === 'date' && k === 'lt' ? 'before' : k]]);
};

export type RRule = { c: string; o: string; v: string };
export type Choice = { src: string; view: 'table' | 'list'; cols: string[]; by: string; grain: string; split: string; sum: string[]; agg: string; rules: RRule[]; op: 'and' | 'or'; per: string; dc: string; from: string; to: string; prj: string };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: string) => DAY.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const pick = <T extends string>(v: unknown, of: readonly (readonly [string, string])[] | string[], or: T) => ((of as any[]).some((x) => (Array.isArray(x) ? x[0] : x) === v) ? (v as T) : or);

/** Cleans a choice from the address bar or from a saved report: unknown columns, wrong rules and half dates are dropped. */
export function cleanChoice(raw: Record<string, any>): Choice {
  const def = sourceOf(raw.src);
  const has = (k: any) => def.columns.find((c) => c.key === k);
  const list = (v: any): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []).filter((x: any) => has(x));
  const cols = list(raw.cols);
  const rules = (Array.isArray(raw.rules) ? raw.rules : []).slice(0, 12).flatMap((r: any): RRule[] => {
    const c = has(r?.c), v = String(r?.v ?? '').trim().slice(0, 200);
    if (!c || !opsFor(c).some(([k]) => k === r.o)) return [];
    if (r.o === 'nu' || r.o === 'nn') return [{ c: c.key, o: r.o, v: '' }];
    if (!v) return [];
    if (c.type === 'num') { const n = parseNumber(v); return n === null || Number.isNaN(n) ? [] : [{ c: c.key, o: r.o, v: plainNumber(n) }]; }
    if (c.type === 'date' && !isDay(v)) return [];
    if (c.type === 'bool' && v !== 'true' && v !== 'false') return [];
    return [{ c: c.key, o: r.o, v }];
  });
  const by = has(raw.by) ? String(raw.by) : def.by;
  return {
    src: def.key, view: raw.view === 'list' ? 'list' : 'table', cols: cols.length ? Array.from(new Set(cols)) : def.cols, by, grain: pick(raw.grain, GRAINS, 'month'),
    split: has(raw.split) && raw.split !== by ? String(raw.split) : '', sum: raw.sum === undefined ? def.sum : Array.from(new Set(list(raw.sum))).filter((k) => has(k)?.type === 'num').slice(0, 4),
    agg: pick(raw.agg, AGGS, 'sum'), rules, op: raw.op === 'or' ? 'or' : 'and', per: pick(raw.per, PERIODS, 'all'), dc: has(raw.dc)?.type === 'date' ? String(raw.dc) : def.date,
    from: isDay(String(raw.from ?? '')) ? raw.from : '', to: isDay(String(raw.to ?? '')) ? raw.to : '', prj: UUID.test(String(raw.prj ?? '')) ? raw.prj : '',
  };
}

/** The choice as an address, without what is the same as the starting report. */
export function choiceQuery(c: Choice): string {
  const def = sourceOf(c.src), q = new URLSearchParams({ src: c.src });
  const put = (k: string, v: string, base: string) => { if (v !== base) q.set(k, v); };
  put('view', c.view, 'table'); put('cols', c.cols.join(','), def.cols.join(',')); put('by', c.by, def.by); put('grain', c.grain, 'month'); put('split', c.split, '');
  put('sum', c.sum.join(','), def.sum.join(',')); put('agg', c.agg, 'sum'); put('op', c.op, 'and'); put('per', c.per, 'all'); put('dc', c.dc, def.date);
  if (c.per === 'custom') { put('from', c.from, ''); put('to', c.to, ''); }
  put('prj', c.prj, '');
  if (c.rules.length) q.set('rules', JSON.stringify(c.rules));
  return q.toString();
}
export function readChoice(sp: Record<string, string | string[] | undefined>): Choice {
  const flat = Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  let rules: unknown = [];
  try { rules = JSON.parse(flat.rules ?? '[]'); } catch { /* a broken address opens the report without rules */ }
  return cleanChoice({ ...flat, rules });
}

const iso = (y: number, mo: number, day: number) => new Date(Date.UTC(y, mo, day)).toISOString().slice(0, 10);
/** First and last day of the chosen period; a saved report with "this month" moves along with the calendar. */
export function periodRange(c: Pick<Choice, 'per' | 'from' | 'to'>, today: string): { from: string | null; to: string | null } {
  const [y, mo] = today.split('-').map(Number);
  switch (c.per) {
    case 'this_month': return { from: iso(y, mo - 1, 1), to: iso(y, mo, 0) };
    case 'last_month': return { from: iso(y, mo - 2, 1), to: iso(y, mo - 1, 0) };
    case 'last_90': return { from: new Date(Date.parse(today) - 89 * 864e5).toISOString().slice(0, 10), to: today };
    case 'this_year': return { from: iso(y, 0, 1), to: iso(y, 11, 31) };
    case 'last_year': return { from: iso(y - 1, 0, 1), to: iso(y - 1, 11, 31) };
    case 'custom': return { from: c.from || null, to: c.to || null };
    default: return { from: null, to: null };
  }
}

const like = (v: string) => v.replace(/[\\%_]/g, (x) => '\\' + x).replace(/\*/g, '_');
const quoted = (v: string) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
/** One rule in the filter language of the data service; the same meaning as in rb_summary. */
export function ruleFilter(r: RRule): string {
  switch (r.o) {
    case 'cs': return `${r.c}.ilike.${quoted(`%${like(r.v)}%`)}`;
    case 'bw': return `${r.c}.ilike.${quoted(`${like(r.v)}%`)}`;
    case 'ne': return `${r.c}.neq.${quoted(r.v)},${r.c}.is.null`;
    case 'nu': return `${r.c}.is.null`;
    case 'nn': return `${r.c}.not.is.null`;
    default: return `${r.c}.${r.o}.${quoted(r.v)}`;
  }
}
/** The same choice as a list definition: rules, period and project. */
export function listDef(c: Choice, today: string): GridDef {
  const def = sourceOf(c.src), { from, to } = periodRange(c, today);
  return {
    key: c.src, title: def.title, source: c.src, columns: def.columns, defaultSort: c.dc, defaultDir: 'desc',
    extra: (q: any) => {
      if (c.op === 'or' && c.rules.length) q = q.or(c.rules.map(ruleFilter).join(','));
      else for (const r of c.rules) q = q.or(ruleFilter(r));
      if (from) q = q.gte(c.dc, from);
      if (to) q = q.lte(c.dc, to);
      return c.prj ? q.eq('project_id', c.prj) : q;
    },
  };
}
export const runList = (db: SupabaseClient, c: Choice, today: string, sp: { s?: string; d?: string; p?: string } = {}, all = false) => runGrid(db, listDef(c, today), sp, all);

export type SumRow = { g: string | null; s: string | null; cur: string | null; n: number; v: Record<string, number | null> };
export type Summary = { rows: SumRow[]; totals: Omit<SumRow, 'g' | 's'>[]; cut: boolean };
/** Amounts are split by currency: euros and liras are never added together. */
export const byCurrency = (c: Choice) => { const def = sourceOf(c.src); return !!def.currency && c.sum.some((k) => def.columns.find((x) => x.key === k)?.money); };
export async function runSummary(db: SupabaseClient, c: Choice, today: string): Promise<{ data: Summary | null; error?: string }> {
  const { from, to } = periodRange(c, today);
  const { data, error } = await db.rpc('rb_summary', {
    p_source: c.src, p_group: c.by, p_grain: c.grain, p_split: c.split || null, p_measures: c.sum, p_agg: c.agg, p_currency: byCurrency(c) ? sourceOf(c.src).currency : null,
    p_rules: c.rules, p_op: c.op, p_date: from || to ? c.dc : null, p_from: from, p_to: to, p_project: c.prj || null,
  });
  return { data: (data as Summary) ?? null, error: error?.message };
}

/** The name of a group: the label of a code, the month of a date. */
export function groupLabel(c: Choice, key: string, v: string | null): string {
  const col = sourceOf(c.src).columns.find((x) => x.key === key);
  if (v === null || v === '') return tx('(empty)');
  if (col?.type !== 'date') return col ? cellText(col.type === 'bool' ? { ...col, type: 'text' } : col, v === 'true' && col.type === 'bool' ? tx('Yes') : v === 'false' && col.type === 'bool' ? tx('No') : v) : v;
  const day = new Date(v + 'T00:00:00Z');
  if (c.grain === 'year') return v.slice(0, 4);
  if (c.grain === 'quarter') return tx('Q{q} {y}', { q: Math.floor(day.getUTCMonth() / 3) + 1, y: v.slice(0, 4) });
  return c.grain === 'month' ? day.toLocaleDateString(uiLocale(), { month: 'short', year: 'numeric', timeZone: 'UTC' }) : fmtDay(v);
}

/** Rows of the total table: dates in calendar order, everything else with the largest first. */
export function sortRows(c: Choice, rows: SumRow[]): SumRow[] {
  const isDate = sourceOf(c.src).columns.find((x) => x.key === c.by)?.type === 'date', k = c.sum[0];
  return [...rows].sort((a, z) => (a.cur ?? '').localeCompare(z.cur ?? '') || (isDate ? (a.g === null ? 1 : 0) - (z.g === null ? 1 : 0) || (a.g ?? '').localeCompare(z.g ?? '') : 0)
    || (k ? Number(z.v[k] ?? 0) - Number(a.v[k] ?? 0) : z.n - a.n) || String(a.g).localeCompare(String(z.g)));
}

/** The address of the records behind one group; null where one more rule cannot be added without changing the others. */
export function behind(c: Choice, row: Pick<SumRow, 'g' | 's' | 'cur'>): string | null {
  if (c.op === 'or' && c.rules.length > 1) return null;
  const def = sourceOf(c.src), next: Choice = { ...c, op: 'and', view: 'list', rules: [...c.rules] };
  const add = (key: string, v: string | null) => {
    const col = def.columns.find((x) => x.key === key)!;
    if (v === null || v === '') { next.rules.push({ c: key, o: 'nu', v: '' }); return; }
    if (col.type !== 'date') { next.rules.push({ c: key, o: 'eq', v }); return; }
    const [y, mo, day] = v.split('-').map(Number);
    const end = c.grain === 'day' ? iso(y, mo - 1, day + 1) : c.grain === 'month' ? iso(y, mo, 1) : c.grain === 'quarter' ? iso(y, mo + 2, 1) : iso(y + 1, 0, 1);
    next.rules.push({ c: key, o: 'gt', v: iso(y, mo - 1, day - 1) }, { c: key, o: 'lt', v: end });
  };
  add(c.by, row.g);
  if (c.split) add(c.split, row.s);
  if (byCurrency(c)) add(def.currency!, row.cur);
  return next.rules.length > 12 ? null : choiceQuery(next);
}
