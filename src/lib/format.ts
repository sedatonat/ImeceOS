import { tx, L, uiLocale } from './tx';
// Date format (app wide): dd.mm.yyyy - weekday - HH:MM  →  09.12.2026 - Wednesday - 14:30
// Short weekday name in narrow places (table cell): 09.12.2026 - Wed - 14:30
const TZ = 'Europe/Istanbul';
export const WEEKDAYS = L(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
export const WEEKDAYS_S = L(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
const DTF = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
type Parts = { y: string; m: string; d: string; wd: number; hh?: string; mm?: string };
const dow = (y: string, m: string, d: string) => new Date(Date.UTC(+y, +m - 1, +d)).getUTCDay();
export function dateParts(v?: string | Date | null): Parts | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string') {
    const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (a) return { y: a[1], m: a[2], d: a[3], wd: dow(a[1], a[2], a[3]) };
  }
  const dt = v instanceof Date ? v : new Date(v);
  if (isNaN(dt.getTime())) return null;
  const o: Record<string, string> = {};
  for (const p of DTF.formatToParts(dt)) o[p.type] = p.value;
  return { y: o.year, m: o.month, d: o.day, wd: dow(o.year, o.month, o.day), hh: o.hour, mm: o.minute };
}
const build = (v: string | Date | null | undefined, time: boolean, short: boolean, day: boolean) => {
  const p = dateParts(v);
  if (!p) return '—';
  let r = `${p.d}.${p.m}.${p.y}`;
  if (day) r += ` - ${(short ? WEEKDAYS_S : WEEKDAYS)[p.wd]}`;
  if (time && p.hh !== undefined) r += ` - ${p.hh}:${p.mm}`;
  return r;
};
export const fmtDate = (v?: string | Date | null) => build(v, false, false, true); // 09.12.2026 - Wednesday
export const fmtDateS = (v?: string | Date | null) => build(v, false, true, true); // 09.12.2026 - Wed
export const fmtDay = (v?: string | Date | null) => build(v, false, false, false); // 09.12.2026
export const fmtDateTime = (v?: string | Date | null) => build(v, true, false, true); // 09.12.2026 - Wednesday - 14:30
export const fmtDateTimeS = (v?: string | Date | null) => build(v, true, true, true); // 09.12.2026 - Wed - 14:30
export const fmtTime = (v?: string | Date | null) => { const p = dateParts(v); return p && p.hh !== undefined ? `${p.hh}:${p.mm}` : '—'; };
/** Every figure of the program has thousands separators and two decimals: 1,250.00. What is counted (people, pieces, days, item numbers) is written whole: `d` = 0.
 *  A figure below 0.1 may show up to `d` decimals, or 0.004 would read 0.00. */
export const fmtNum = (v?: number | string | null, d = 2) => {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v), most = d === 0 ? 0 : n !== 0 && Math.abs(n) < 0.1 ? Math.max(2, d) : 2;
  return n.toLocaleString(uiLocale(), { minimumFractionDigits: Math.min(2, most), maximumFractionDigits: most });
};
/** An amount of money, always with two decimals: "2.887.590,50". `d` as in fmtNum, for very small unit prices. */
export const fmtMoney = (v?: number | string | null, d = 2) => fmtNum(v, d || 2);
/** A rate of exchange: four decimals, as the central bank writes it. */
export const fmtRate = (v?: number | string | null) =>
  v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString(uiLocale(), { minimumFractionDigits: 4, maximumFractionDigits: 6 });
/** A stored amount of money for a text box, with thousands separators. Always two decimals at least: "18.555" alone could also be a small number.
 *  `d` is the most decimals: 6 for a unit price, so that saving it again does not round it. */
export const amountInput = (v?: number | string | null, d = 2) =>
  v === null || v === undefined || v === '' ? '' : Number(v).toLocaleString(uiLocale(), { minimumFractionDigits: 2, maximumFractionDigits: d });
/** A stored figure for a text box: thousands separators, two decimals, and up to six where it has them, so that saving it again does not round it. */
export const decimalInput = (v?: number | string | null) => amountInput(v, 6);
/** Fields that are counted, by their name: they stay whole numbers. */
const COUNTED = /(days|months|weeks|minutes|count|sort|year|people|persons|headcount|pieces|floors?|rooms|beds|seats)$/;
/** The same for forms that are built from a list of fields. */
export const figureInput = (key: string, v?: number | string | null, whole = COUNTED.test(key)) => (whole ? String(v ?? '') : decimalInput(v));
export const figureMode = (key: string, whole = COUNTED.test(key)) => (whole ? 'numeric' as const : 'decimal' as const);
/** The percent sign where the language puts it: %35 in Turkish, 35% in English. */
/** In Turkish the sign stands in front, after the minus: -%0,6. */
export const pctText = (p: number | string) => { const v = typeof p === 'number' ? fmtNum(p) : p; return uiLocale() === 'tr-TR' ? v.replace(/^([-−]?)/, '$1%') : `${v}%`; };
export const ago = (v?: string | null) => {
  if (!v) return '—';
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 60) return tx('just now');
  if (s < 3600) return tx('{n} min ago', { n: Math.floor(s / 60) });
  if (s < 86400) return tx('{n} h ago', { n: Math.floor(s / 3600) });
  return tx('{n} days ago', { n: Math.floor(s / 86400) });
};

export const STATUS: Record<string, { label: string; cls: string }> = L({
  draft: { label: 'Draft', cls: 'border-border text-muted' },
  waiting: { label: 'In approval', cls: 'border-warn/50 text-warn' },
  approved: { label: 'Approved', cls: 'border-ok/50 text-ok' },
  declined: { label: 'Rejected', cls: 'border-danger/50 text-danger' },
  suspended: { label: 'Suspended', cls: 'border-danger/50 text-danger' },
  closed: { label: 'Closed', cls: 'border-border text-muted' },
  open: { label: 'Open', cls: 'border-gold/50 text-gold' },
  awarded: { label: 'Awarded', cls: 'border-ok/50 text-ok' },
  cancelled: { label: 'Canceled', cls: 'border-border text-muted' },
  pending: { label: 'Pending approval', cls: 'border-warn/50 text-warn' },
  active: { label: 'Active', cls: 'border-ok/50 text-ok' },
  rejected: { label: 'Rejected', cls: 'border-danger/50 text-danger' },
});
