// Spreadsheet (CSV) templates of the definition lists and the reader for the uploaded file.
import { L, tx, uiLang, type Lang } from './tx';
import { notNumber, parseNumber } from './number';

/** Semicolon, tab or comma separated text with quoted cells ("" inside quotes is one quote). Empty rows are dropped. */
export function parseSheet(text: string): string[][] {
  const s = text.replace(/^\ufeff/, '');
  const first = s.split('\n')[0];
  const sep = first.includes(';') ? ';' : first.includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  row.push(cell.trim()); rows.push(row);
  return rows.filter((r) => r.some(Boolean));
}

export type SheetCol = { key: string; label: string; type?: 'num' | 'bool'; required?: boolean; upper?: boolean };
export type Sheet = { table: string; perm: string; cols: SheetCol[] };

export const SHEETS: Record<string, Sheet> = L<Record<string, Sheet>>({
  stok: { table: 'stock_codes', perm: 'anaveri.stock_codes.import', cols: [
    { key: 'code', label: 'Stock code', required: true, upper: true }, { key: 'description', label: 'Description', required: true }, { key: 'unit', label: 'Unit', upper: true },
    { key: 'min_stock_qty', label: 'Min. stock qty', type: 'num' }, { key: 'size_info', label: 'Size' }, { key: 'color', label: 'Color' },
    { key: 'supplier_part_no', label: 'Supplier part no.' }, { key: 'group_code', label: 'Material group', upper: true },
  ] },
  emtia: { table: 'commodity_codes', perm: 'anaveri.commodity_codes.import', cols: [
    { key: 'code', label: 'Code', required: true, upper: true }, { key: 'name', label: 'Description', required: true }, { key: 'is_deleted', label: 'Is deleted', type: 'bool' },
  ] },
  ambar: { table: 'warehouses', perm: 'anaveri.warehouses.import', cols: [
    { key: 'code', label: 'Code', required: true, upper: true }, { key: 'name', label: 'Name', required: true }, { key: 'description', label: 'Description' },
    { key: 'include_in_stock_totals', label: 'Include in stock totals', type: 'bool' }, { key: 'withdrawal_allowed', label: 'Withdrawal allowed', type: 'bool' },
    { key: 'location', label: 'Location', upper: true },
  ] },
  'ambar-kisi': { table: 'warehouse_transaction_users', perm: 'anaveri.warehouse_transaction_users.import', cols: [{ key: 'alias', label: 'Alias', required: true }] },
});

/** Header row + records → objects holding only the filled cells. Every problem is collected; nothing is half loaded. `lang`: how the file writes its numbers (fileLang). */
export function readSheet(sheet: Sheet, rows: string[][], lang: Lang = uiLang()): { records: Record<string, any>[]; errors: string[] } {
  const records: Record<string, any>[] = [], errors: string[] = [];
  const data = rows.slice(1); // the first row is the template's header (in either language)
  data.forEach((r, i) => {
    const rec: Record<string, any> = {}, e: string[] = [];
    sheet.cols.forEach((c, j) => {
      const v = (r[j] ?? '').trim();
      if (!v) { if (c.required) e.push(tx('{field} is required.', { field: c.label })); return; }
      if (c.type === 'num') { const n = parseNumber(v, lang); if (n !== null && n >= 0) rec[c.key] = n; else e.push(`${c.label}: ${notNumber(v)}`); }
      else if (c.type === 'bool') {
        const t = v.toLocaleLowerCase('tr');
        if (['1', 'yes', 'true', 'evet', 'x'].includes(t)) rec[c.key] = true;
        else if (['0', 'no', 'false', 'hayır'].includes(t)) rec[c.key] = false;
        else e.push(tx('{field}: write Yes or No.', { field: c.label }));
      } else rec[c.key] = c.upper ? v.toUpperCase() : v;
    });
    if (e.length) errors.push(tx('Row {n}: {errors}', { n: i + 2, errors: e.join(', ') })); else records.push(rec);
  });
  return { records, errors };
}
