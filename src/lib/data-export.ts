// One table of the export as an Excel or a CSV file (0137). Values arrive as the exact text the database keeps.
import { safeCell } from './csv';
import { Zip } from './zip';

export type ExCol = { name: string; type: string };
export type ExTable = { name: string; rows: number; columns: ExCol[] };
type Rows = (string | null)[][];

const NUMBER = /^(smallint|integer|numeric|double precision|real)$/;
const CELL = 32_000; // Excel refuses longer cells
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', NS = 'http://schemas.openxmlformats.org';
const text = (s: string) => `<c t="inlineStr"><is><t xml:space="preserve">${esc(s)}</t></is></c>`;

/** Collects the records of a table piece by piece and gives the finished file. */
export class TableFile {
  private parts: string[] = [];
  /** Cells that had to be shortened for Excel. */
  cut = 0;
  private t: ExTable;
  private kind: 'xlsx' | 'csv';
  constructor(t: ExTable, kind: 'xlsx' | 'csv') {
    this.t = t; this.kind = kind;
    const head = t.columns.map((c) => c.name);
    this.parts.push(kind === 'csv' ? `\ufeff${head.join(';')}\r\n` : `${X}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData><row>${head.map(text).join('')}</row>`);
  }
  add(rows: Rows) {
    const num = this.t.columns.map((c) => NUMBER.test(c.type));
    this.parts.push(rows.map((r) => (this.kind === 'csv'
      ? `${r.map((v) => { const s = safeCell(v ?? ''); return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')}\r\n`
      : `<row>${r.map((v, i) => {
          if (v === null || v === '') return '<c/>';
          if (num[i] && /^-?\d{1,15}(\.\d+)?$/.test(v)) return `<c><v>${v}</v></c>`;
          if (v.length > CELL) this.cut++;
          return text(v.length > CELL ? `${v.slice(0, CELL)}…` : v);
        }).join('')}</row>`)).join(''));
  }
  async finish(): Promise<Blob> {
    if (this.kind === 'csv') return new Blob(this.parts);
    const z = new Zip(), add = (n: string, s: string) => z.add(n, new Blob([s]));
    await add('[Content_Types].xml', `${X}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
    await add('_rels/.rels', `${X}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
    await add('xl/workbook.xml', `${X}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets><sheet name="${esc(this.t.name.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
    await add('xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`);
    await z.add('xl/worksheets/sheet1.xml', new Blob([...this.parts, '</sheetData></worksheet>']));
    return z.finish();
  }
}

/** Where the records keep their files. */
const FILE_COLUMNS = ['storage_path', 'file_path', 'photo_path', 'fix_photo_path'];
export function filePaths(t: ExTable, rows: Rows): string[] {
  const at = t.columns.map((c, i) => (FILE_COLUMNS.includes(c.name) ? i : -1)).filter((i) => i >= 0);
  return at.length ? rows.flatMap((r) => at.map((i) => r[i]).filter((v): v is string => !!v && !/^(https?:|\/)/.test(v) && !v.split('/').includes('..'))) : [];
}
