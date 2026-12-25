// Bulk update from a spreadsheet (0135): the lists that can be downloaded, changed and uploaded again.
// The last column of the file carries the record and a fingerprint of every value, so only cells the person
// really changed are taken, and a record that somebody else changed in the meantime is recognised.
import { createHash } from 'crypto';
import { TR } from '../locales/tr/index';
import { fmtDay, fmtNum } from './format';
import { parseNumber } from './number';
import { tx, L, uiLang, type Lang } from './tx';

export type BulkCol = { key: string; label: string; type?: 'num' | 'int' | 'date'; fixed?: boolean; required?: boolean; max?: number; /** database column, when the file shows something else */ field?: string };
export type BulkTarget = { title: string; about: string; table: string; key: string; perm: string; select: string; order: string; /** column of the project filter */ project?: string; href: string; cols: BulkCol[] };
export type BulkRow = { id: string; label: string; after: Record<string, string | number | null>; conflict: boolean };
export const MAX_ROWS = 2000;
export const CLEAR = '-';

export const TARGETS: Record<string, BulkTarget> = L<Record<string, BulkTarget>>({
  vendors: { title: 'Vendor contact details', about: 'Contact person, phone, e-mail, address, payment terms', table: 'vendors', key: 'id', perm: 'procurement.vendors.change', select: '*', order: 'name', href: '/app/vendors', cols: [
    { key: 'name', label: 'Vendor', fixed: true }, { key: 'legal_name', label: 'Legal name' }, { key: 'contact_name', label: 'Contact person' }, { key: 'email', label: 'E-mail' }, { key: 'phone', label: 'Phone' },
    { key: 'website', label: 'Website' }, { key: 'address', label: 'Address' }, { key: 'city', label: 'City' }, { key: 'country', label: 'Country' }, { key: 'payment_terms', label: 'Payment terms' }, { key: 'notes', label: 'Notes' },
  ] },
  employees: { title: 'Employee cards', about: 'Title, manager, phone, e-mail, position, yearly leave', table: 'hr_employees', key: 'id', perm: 'hr.employees.change', select: '*', order: 'reg_no', href: '/app/hr', cols: [
    { key: 'reg_no', label: 'Registration no.', fixed: true }, { key: 'first_name', label: 'First name', fixed: true }, { key: 'last_name', label: 'Last name', fixed: true }, { key: 'title', label: 'Title' },
    { key: 'manager_reg_no', label: 'Registration no. of the manager', field: 'manager_id' }, { key: 'email', label: 'E-mail' }, { key: 'phone', label: 'Phone' }, { key: 'position_code', label: 'Position code' },
    { key: 'annual_leave_days', label: 'Yearly leave (days)', type: 'num', required: true, max: 366 }, { key: 'leave_before', label: 'Leave used before our records', type: 'num', required: true, max: 2000 }, { key: 'note', label: 'Notes' },
  ] },
  equipment: { title: 'Machine cards', about: 'Make, model, plate, place and rates', table: 'eq_assets', key: 'id', perm: 'equipment.eq_assets.change', select: '*', order: 'code', project: 'project_id', href: '/app/equipment/assets', cols: [
    { key: 'code', label: 'Code', fixed: true }, { key: 'name', label: 'Name', required: true }, { key: 'make', label: 'Make' }, { key: 'model', label: 'Model' }, { key: 'year', label: 'Year', type: 'int', max: 2100 }, { key: 'serial_no', label: 'Serial no.' },
    { key: 'plate', label: 'Plate' }, { key: 'capacity', label: 'Capacity' }, { key: 'yard', label: 'Yard' }, { key: 'location', label: 'Location' }, { key: 'rate_hour', label: 'Hourly rate', type: 'num' },
    { key: 'rate_standby_hour', label: 'Hourly standby rate', type: 'num' }, { key: 'rate_day', label: 'Daily rate', type: 'num' }, { key: 'rate_month', label: 'Monthly rate', type: 'num' }, { key: 'note', label: 'Notes' },
  ] },
  stock_codes: { title: 'Stock codes', about: 'Description, unit, minimum stock, size', table: 'stock_codes', key: 'code', perm: 'anaveri.stock_codes.change', select: '*', order: 'code', href: '/app/master-data', cols: [
    { key: 'code', label: 'Stock code', fixed: true }, { key: 'description', label: 'Description', required: true }, { key: 'unit', label: 'Unit' }, { key: 'min_stock_qty', label: 'Min. stock qty', type: 'num' },
    { key: 'size_info', label: 'Size' }, { key: 'color', label: 'Color' }, { key: 'supplier_part_no', label: 'Supplier part no.' },
  ] },
  order_dates: { title: 'Delivery dates of orders', about: 'Expected and confirmed date of every open order line', table: 'po_lines', key: 'id', perm: 'procurement.po.change', select: 'id, item_no, description, current_eta, confirmed_eta, current_supply_days, po!inner(number, status, project_id)', order: 'id', project: 'po.project_id', href: '/app/orders', cols: [
    { key: 'number', label: 'Order no.', fixed: true }, { key: 'item_no', label: 'Item no.', fixed: true }, { key: 'description', label: 'Description', fixed: true }, { key: 'current_eta', label: 'Expected delivery', type: 'date' },
    { key: 'confirmed_eta', label: 'Confirmed delivery', type: 'date' }, { key: 'current_supply_days', label: 'Supply time (days)', type: 'int', max: 3650 },
  ] },
  activities: { title: 'Schedule activities', about: 'Start, finish, progress and who is responsible', table: 'pl_activities', key: 'id', perm: 'saha.pl_schedules.change', select: '*, pl_schedules!inner(name, project_id)', order: 'id', project: 'pl_schedules.project_id', href: '/app/planning', cols: [
    { key: 'schedule', label: 'Schedule', fixed: true }, { key: 'code', label: 'Code', fixed: true }, { key: 'name', label: 'Activity', fixed: true }, { key: 'start_date', label: 'Start', type: 'date' }, { key: 'finish_date', label: 'Finish', type: 'date' },
    { key: 'progress', label: 'Progress %', type: 'num', required: true, max: 100 }, { key: 'responsible', label: 'Responsible' },
  ] },
});
export const targetOf = (k: string | null | undefined): BulkTarget | null => (k && Object.prototype.hasOwnProperty.call(TARGETS, k) ? TARGETS[k] : null);
export const CONTROL = 'Control (do not change)';

/** One way of writing a value, so that 12.50 and 12.5 are the same. */
const plain = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v) : String(v).trim());
const mark = (v: unknown) => createHash('sha1').update(plain(v)).digest('hex').slice(0, 6);
const edits = (t: BulkTarget) => t.cols.filter((c) => !c.fixed);
export const controlOf = (t: BulkTarget, r: Record<string, any>) => `${r[t.key]}|${edits(t).map((c) => mark(r[c.key])).join('.')}`;

/** Header and records of the file to download. */
export const sheetRows = (t: BulkTarget, records: Record<string, any>[]): (string | number)[][] => [
  [...t.cols.map((c) => c.label), tx(CONTROL)],
  ...records.map((r) => [...t.cols.map((c) => (typeof r[c.key] === 'number' ? r[c.key] : plain(r[c.key]))), controlOf(t, r)]),
];

/** The record keys of an uploaded file, or null when it is not a file downloaded from this list. */
export function fileIds(t: BulkTarget, grid: (string | number)[][]): string[] | null {
  const at = columns(t, grid).control;
  return at < 0 ? null : grid.slice(1).map((r) => String(r[at] ?? '').split('|')[0]).filter(Boolean);
}
function columns(t: BulkTarget, grid: (string | number)[][]) {
  // The file can be in the other language than the screen.
  const head = (grid[0] ?? []).map((h) => String(h).trim());
  const find = (label: string) => head.findIndex((h) => h === label || TR[h] === label || h === TR[label]);
  return { control: head.findIndex((h) => h === CONTROL || h === TR[CONTROL]), at: new Map(t.cols.map((c) => [c.key, find(c.label)])) };
}

function read(c: BulkCol, v: string | number, lang: Lang): { value?: string | number | null; error?: string } {
  if (typeof v === 'string' && v.trim() === CLEAR) return c.required ? { error: tx('{field} is required.', { field: c.label }) } : { value: null };
  if (c.type === 'date') {
    let d = '';
    if (typeof v === 'number') d = v > 0 && v < 200_000 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10) : '';
    else {
      const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v.trim()) ?? /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(v.trim());
      if (m) { const [y, mo, day] = m[1].length === 4 ? [m[1], m[2], m[3]] : [m[3], m[2], m[1]]; d = `${y}-${mo.padStart(2, '0')}-${day.padStart(2, '0')}`; }
      const p = d ? new Date(`${d}T00:00:00Z`) : null;
      if (!p || Number.isNaN(+p) || p.toISOString().slice(0, 10) !== d) d = '';
    }
    return d ? { value: d } : { error: tx('{field}: not a date (write it as 31.12.2026).', { field: c.label }) };
  }
  if (c.type) {
    const n = typeof v === 'number' ? v : parseNumber(v, lang);
    if (n === null || !Number.isFinite(n) || n < 0 || (c.type === 'int' && !Number.isInteger(n))) return { error: tx('{field}: not a number.', { field: c.label }) };
    return c.max !== undefined && n > c.max ? { error: tx('{field}: at most {n}.', { field: c.label, n: c.max }) } : { value: n };
  }
  const s = String(v).trim();
  return s.length > 1000 ? { error: tx('{field}: at most {n} characters.', { field: c.label, n: 1000 }) } : { value: s };
}

/** What the person changed in the file against the records as they are now. An empty cell changes nothing. */
export function compare(t: BulkTarget, grid: (string | number)[][], records: Record<string, any>[], lang: Lang = uiLang()): { rows: BulkRow[]; errors: string[]; read: number } {
  const { control, at } = columns(t, grid), now = new Map(records.map((r) => [String(r[t.key]), r]));
  const rows: BulkRow[] = [], errors: string[] = [], seen = new Set<string>();
  let count = 0;
  grid.slice(1).forEach((line, i) => {
    if (!line.some((x) => String(x).trim())) return;
    const bad = (e: string) => errors.push(tx('Row {n}: {errors}', { n: i + 2, errors: e }));
    const [id, prints] = String(line[control] ?? '').split('|'), was = (prints ?? '').split('.');
    count++;
    if (!id || was.length !== edits(t).length) return bad(tx('new rows cannot be added here, or the control column was changed.'));
    if (seen.has(id)) return bad(tx('the same record is in the file twice.'));
    seen.add(id);
    const rec = now.get(id);
    if (!rec) return bad(tx('this record was not found.'));
    const after: BulkRow['after'] = {}, e: string[] = [];
    let conflict = false;
    edits(t).forEach((c, k) => {
      const j = at.get(c.key) ?? -1, raw = j < 0 ? '' : line[j] ?? '';
      if (raw === '' || (typeof raw === 'string' && !raw.trim()) || mark(raw) === was[k]) return;
      const v = read(c, raw, lang);
      if (v.error) { e.push(v.error); return; }
      if (mark(v.value) === was[k] || mark(v.value) === mark(rec[c.key])) return;
      after[c.key] = v.value!;
      if (mark(rec[c.key]) !== was[k]) conflict = true;
    });
    if (e.length) bad(e.join(' '));
    else if (Object.keys(after).length) rows.push({ id, label: t.cols.filter((c) => c.fixed).slice(0, 3).map((c) => plain(rec[c.key])).filter(Boolean).join(' · '), after, conflict });
  });
  return { rows, errors, read: count };
}

export const showValue = (c: BulkCol, v: unknown) => (v === null || v === undefined || v === '' ? '' : c.type === 'date' ? fmtDay(String(v)) : c.type ? fmtNum(Number(v), 2) : String(v));
