/*
 * The material label of malzemekodu.com: QR code (opens the material there), the nine digits with the last in a box,
 * brand, name, "new / used", bar code. Same sheet sizes as on the site; sizes in millimetres and points.
 */
import QRCode from 'qrcode';
import { code128 } from './code128';
import type { Condition, SiteInfo } from './material-code';
import { tx } from './tx';

export type Label = { number: string; brand: string; title: string; condition: Condition; own: string };
type Size = [number, number];
type Format = { id: string; name: () => string; page: Size; label: Size; columns: number; rows: number; left: number; top: number; pitch: number; qr: number; bar: number; barHeight: number; barBeside: boolean; numberSize: number; textSize: number; lines: number };
const A4: Size = [210, 297];
const roll = (label: Size) => ({ page: label, label, columns: 1, rows: 1, left: 0, top: 0, pitch: 0 });
export const FORMATS: Format[] = [
  { id: 'a4-8', name: () => tx('A4 sheet, 8 labels (99.1 x 67.7 mm)'), page: A4, label: [99.1, 67.7], columns: 2, rows: 4, left: 4.65, top: 13.1, pitch: 101.6, qr: 1.125, bar: 0.625, barHeight: 14, barBeside: false, numberSize: 24, textSize: 10, lines: 3 },
  { id: 'a4-14', name: () => tx('A4 sheet, 14 labels (99.1 x 38.1 mm)'), page: A4, label: [99.1, 38.1], columns: 2, rows: 7, left: 4.65, top: 15.15, pitch: 101.6, qr: 0.875, bar: 0.5, barHeight: 7, barBeside: true, numberSize: 19, textSize: 7.5, lines: 2 },
  { id: 'a4-21', name: () => tx('A4 sheet, 21 labels (63.5 x 38.1 mm)'), page: A4, label: [63.5, 38.1], columns: 3, rows: 7, left: 7.21, top: 15.15, pitch: 66.04, qr: 0.625, bar: 0.375, barHeight: 7, barBeside: false, numberSize: 14, textSize: 6.5, lines: 2 },
  { id: 'roll-100', name: () => tx('Label roll, 100 x 50 mm'), ...roll([100, 50]), qr: 1, bar: 0.5, barHeight: 10, barBeside: true, numberSize: 26, textSize: 9, lines: 4 },
  { id: 'roll-60', name: () => tx('Label roll, 60 x 40 mm'), ...roll([60, 40]), qr: 0.625, bar: 0.375, barHeight: 7, barBeside: false, numberSize: 15, textSize: 7, lines: 4 },
];
export const formatOf = (id: string | null | undefined) => FORMATS.find((f) => f.id === id) ?? FORMATS[0];
export const conditionOf = (v: string | null | undefined): Condition => (v === 'IE' ? 'IE' : 'SF');
export const conditionName = (c: Condition) => (c === 'IE' ? tx('Used') : tx('New'));

/** The label of one stock code; `brand` is the four characters of a brand the site knows, or nothing. */
export function labelOf(title: string, info: SiteInfo, condition: Condition, brand?: string | null, own = ''): Label {
  const b = info.brands.find((x) => x.suffix === brand);
  return { number: (b ?? info).labels[condition], brand: b?.name ?? '', title, condition, own };
}

/** The short address in the QR code; the site keeps it working. */
export const labelAddress = (number: string) => `HTTPS://MALZEMEKODU.COM/${number}`;
const esc = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h-${w}z`;
const QUIET = 4, BAR_WIDTH = 101;

function qrSvg(number: string, mm: number) {
  const { size, data } = QRCode.create(labelAddress(number), { errorCorrectionLevel: 'M' }).modules, width = size + 2 * QUIET;
  let path = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) path += box(x + QUIET, y + QUIET, 1, 1);
  return `<svg class="qr" viewBox="0 0 ${width} ${width}" shape-rendering="crispEdges" style="width:${width * mm}mm;height:${width * mm}mm"><path d="${path}"/></svg>`;
}
function barSvg(number: string, f: Format) {
  let x = 0;
  const path = code128(number).map((w, i) => { const at = x; x += w; return i % 2 ? '' : box(at, 0, w, 1); }).join('');
  return `<svg class="bar" viewBox="0 0 ${BAR_WIDTH} 1" preserveAspectRatio="none" shape-rendering="crispEdges" style="width:${BAR_WIDTH * f.bar}mm;height:${f.barHeight}mm"><path d="${path}"/></svg>`;
}

export function labelCard(l: Label, f: Format): string {
  const bar = barSvg(l.number, f);
  return `<div class="lbl" style="width:${f.label[0]}mm;height:${f.label[1]}mm"><div class="row">${qrSvg(l.number, f.qr)}<div class="txt" style="font-size:${f.textSize}pt">`
    + `<div class="no" style="font-size:${f.numberSize}pt">${l.number.slice(0, 8)}<span class="digit">${l.number[8]}</span></div>`
    + (l.brand ? `<div class="brand">${esc(l.brand)}</div>` : '')
    + `<div class="name" style="-webkit-line-clamp:${f.lines + (l.brand ? 0 : 1)}">${esc(l.title)}</div>`
    + `<div class="meta"><span class="cond">${esc(conditionName(l.condition).toLocaleUpperCase())}</span>${l.own ? `<span class="own">${esc(l.own)}</span>` : ''}</div>`
    + `${f.barBeside ? bar : ''}</div></div>${f.barBeside ? '' : bar}</div>`;
}

export const LABEL_CSS = '.lbl{box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;overflow:hidden;padding:2mm;background:#fff;color:#000;font-family:Arial,sans-serif;line-height:1.2}'
  + '.lbl .row{display:flex;align-items:center;gap:1mm;min-height:0}.lbl .qr,.lbl .bar{flex:none;fill:#000}.lbl .bar{display:block;margin:0 auto}.lbl .txt{min-width:0;flex:1}'
  + '.lbl .no{font-weight:700;line-height:1.1;white-space:nowrap}.lbl .digit{display:inline-block;margin-left:.3em;padding:0 .24em;border:max(1px,.05em) solid;border-radius:.14em;line-height:1.2}'
  + '.lbl .brand{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lbl .name{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:break-word}'
  + '.lbl .meta{display:flex;align-items:center;gap:1.5mm;margin-top:.6mm}.lbl .cond{flex:none;padding:0 .5em;background:#000;color:#fff;font-weight:700;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
  + '.lbl .own{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}';

/** At most this many labels in one print. */
export const MAX_LABELS = 2000;

/**
 * The print page: a small form (sheet size, condition, copies, labels left blank on a used sheet) that stays off the paper,
 * then the pages. `keep`: parameters of the address that the form has to send again. `extra`: cards of items without a material label.
 */
export function labelSheet(labels: Label[], opt: { format: Format; condition: Condition; copies: number; skip: number; keep: [string, string][]; lang: string; note?: string; extra?: string }): string {
  const f = opt.format, size = f.columns * f.rows;
  const all = labels.flatMap((l) => Array.from({ length: opt.copies }, () => l)).slice(0, MAX_LABELS);
  const cells = [...Array.from({ length: Math.min(opt.skip, size - 1) }, () => null), ...all];
  const pages = Array.from({ length: all.length ? Math.ceil(cells.length / size) : 0 }, (_, p) => cells.slice(p * size, (p + 1) * size)
    .map((l, i) => (l ? `<div style="position:absolute;left:${f.left + (i % f.columns) * f.pitch}mm;top:${f.top + Math.floor(i / f.columns) * f.label[1]}mm">${labelCard(l, f)}</div>` : '')).join(''));
  const option = (value: string, name: string, on: boolean) => `<option value="${value}"${on ? ' selected' : ''}>${esc(name)}</option>`;
  const form = `<form class="bar-top" method="get">${opt.keep.map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('')}`
    + `<label>${tx('Label')} <select name="format">${FORMATS.map((x) => option(x.id, x.name(), x.id === f.id)).join('')}</select></label>`
    + `<label>${tx('Condition')} <select name="condition">${(['SF', 'IE'] as const).map((c) => option(c, conditionName(c), c === opt.condition)).join('')}</select></label>`
    + `<label>${tx('Copies of each')} <input type="number" name="copies" min="1" max="100" value="${opt.copies}"></label>`
    + `<label>${tx('Skip at the start')} <input type="number" name="skip" min="0" max="${size - 1}" value="${opt.skip}"></label>`
    + `<button>${tx('Show')}</button><button type="button" onclick="window.print()">${tx('Print')}</button>`
    + `<span>${tx('In the print window choose 100% scale and no margins.')}${opt.note ? ` ${esc(opt.note)}` : ''}</span></form>`;
  return `<!DOCTYPE html><html lang="${esc(opt.lang)}"><head><meta charset="utf-8"><title>${tx('Material labels')}</title><style>@page{size:${f.page[0]}mm ${f.page[1]}mm;margin:0}body{margin:0;font-family:Arial,sans-serif;background:#ddd}`
    + '.bar-top{display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:12px;background:#fff;font-size:13px}.bar-top input{width:64px}'
    + `.page{position:relative;width:${f.page[0]}mm;height:${f.page[1]}mm;overflow:hidden;margin:12px auto;background:#fff}@media print{body{background:none}.bar-top{display:none}.page{margin:0;break-inside:avoid}.page+.page{break-before:page}}${LABEL_CSS}</style></head>`
    + `<body>${form}${pages.map((p) => `<section class="page">${p}</section>`).join('')}${opt.extra ?? ''}</body></html>`;
}

/** Reads the print choices of an address. */
export function sheetChoices(q: URLSearchParams) {
  const n = (key: string, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(Number(q.get(key))) || min));
  return { format: formatOf(q.get('format')), condition: conditionOf(q.get('condition')), copies: n('copies', 1, 100), skip: n('skip', 0, 20) };
}
