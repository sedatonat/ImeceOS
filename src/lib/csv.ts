import { tx } from './tx';
// ISO date → dd.mm.yyyy (with time dd.mm.yyyy HH:mm, Istanbul). No day name, so that Excel reads it as a date.
// (Kept here: tests import this file on its own.)
export const csvDate = (v: string) => {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (day) return `${day[3]}.${day[2]}.${day[1]}`;
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)?$/.test(v)) return v;
  const d = new Date(v);
  if (isNaN(d.getTime())) return v;
  const o: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d)) o[x.type] = x.value;
  return `${o.day}.${o.month}.${o.year} ${o.hour}:${o.minute}`;
};
// CSV formula injection: a cell starting with = + - @ (or tab / carriage return) is run as a formula by
// Excel / LibreOffice. Such text gets a leading ' so it stays text. Plain numbers (-12,5) are left alone.
const PLAIN_NUMBER = /^[+-]?\d[\d.,\s]*$/;
export const safeCell = (s: string) => (/^[=+\-@\t\r]/.test(s) && !PLAIN_NUMBER.test(s) ? `'${s}` : s);
export const csvEsc = (v: any) => { if (v === null || v === undefined) return ''; const s = typeof v === 'number' ? String(v).replace('.', ',') : safeCell(csvDate(String(v))); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (rows: any[][]) => '﻿' + rows.map((r) => r.map(csvEsc).join(';')).join('\r\n');
export const csvResponse = (rows: any[][], name: string) => new Response(toCsv(rows), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}.csv"` } });
export const LINE_HEAD = (t: string) => [tx('Item no.'), tx('Item description'), tx('Qty'), tx('Unit'), tx('Material type'), tx('Stock code'), tx('Cost code'), 'WPS', t === 'mr' ? tx('Est. unit price') : tx('Unit price'), tx('Ccy'), 'ROS', tx('Tag'), tx('Drawing no.'), tx('Manufacturer'), tx('Note')];
