// Tarih biçimi (uygulama geneli): gg.aa.yyyy - gggg - SS:dd  →  09.12.2026 - Çarşamba - 14:30
// Dar yerlerde (tablo hücresi) kısa gün adı: 09.12.2026 - Çar - 14:30
const TZ = 'Europe/Istanbul';
export const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
export const WEEKDAYS_S = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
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
export const fmtDate = (v?: string | Date | null) => build(v, false, false, true); // 09.12.2026 - Çarşamba
export const fmtDateS = (v?: string | Date | null) => build(v, false, true, true); // 09.12.2026 - Çar
export const fmtDay = (v?: string | Date | null) => build(v, false, false, false); // 09.12.2026
export const fmtDateTime = (v?: string | Date | null) => build(v, true, false, true); // 09.12.2026 - Çarşamba - 14:30
export const fmtDateTimeS = (v?: string | Date | null) => build(v, true, true, true); // 09.12.2026 - Çar - 14:30
export const fmtTime = (v?: string | Date | null) => { const p = dateParts(v); return p && p.hh !== undefined ? `${p.hh}:${p.mm}` : '—'; };
export const fmtNum = (v?: number | string | null, d = 2) =>
  v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: d });
export const ago = (v?: string | null) => {
  if (!v) return '—';
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  return `${Math.floor(s / 86400)} gün önce`;
};

export const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Taslak', cls: 'border-border text-muted' },
  waiting: { label: 'Onayda', cls: 'border-warn/50 text-warn' },
  approved: { label: 'Onaylı', cls: 'border-ok/50 text-ok' },
  declined: { label: 'Reddedildi', cls: 'border-danger/50 text-danger' },
  suspended: { label: 'Askıda', cls: 'border-danger/50 text-danger' },
  closed: { label: 'Kapalı', cls: 'border-border text-muted' },
  open: { label: 'Açık', cls: 'border-gold/50 text-gold' },
  awarded: { label: 'Verildi', cls: 'border-ok/50 text-ok' },
  cancelled: { label: 'İptal', cls: 'border-border text-muted' },
  pending: { label: 'Onay bekliyor', cls: 'border-warn/50 text-warn' },
  active: { label: 'Aktif', cls: 'border-ok/50 text-ok' },
  rejected: { label: 'Reddedildi', cls: 'border-danger/50 text-danger' },
};
