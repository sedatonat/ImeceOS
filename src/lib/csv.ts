export const csvEsc = (v: any) => { if (v === null || v === undefined) return ''; const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (rows: any[][]) => '﻿' + rows.map((r) => r.map(csvEsc).join(';')).join('\r\n');
export const csvResponse = (rows: any[][], name: string) => new Response(toCsv(rows), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}.csv"` } });
export const LINE_HEAD = (t: string) => ['Kalem no', 'Tanım', 'Miktar', 'Birim', 'Malzeme tipi', 'Stok kodu', 'Maliyet kodu', 'WPS', t === 'mr' ? 'Tah. birim fiyat' : 'Birim fiyat', 'Para', 'ROS', 'Tag', 'Çizim no', 'Üretici', 'Not'];
