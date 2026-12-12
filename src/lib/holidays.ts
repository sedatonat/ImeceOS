/**
 * Resmî tatil ve iş günü (Blok 7). Asıl hesap veritabanında (`hr_working_days`, `hr_leave_days` tetikleyicisi);
 * bu dosya formdaki ön izleme ve ekran metinleri için aynı kuralı uygular.
 * Kural: Pazar hiç sayılmaz; Cumartesi kuruluş ayarına göre; tam gün tatil sayılmaz; yarım gün (arife) 0,5 sayılır.
 */
export type Holiday = { day: string; name: string; half_day: boolean; needs_check?: boolean };

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Başlangıç ve bitiş dahil iş günü. Tarihler yyyy-aa-gg. Geçersiz aralıkta 0. */
export function workingDays(start: string, end: string, holidays: Holiday[], saturdayWorkday = true): number {
  if (!start || !end || end < start) return 0;
  const off = new Map(holidays.map((h) => [h.day, h.half_day]));
  let n = 0;
  for (let d = new Date(`${start}T00:00:00Z`), last = new Date(`${end}T00:00:00Z`), i = 0; d <= last && i < 400; d.setUTCDate(d.getUTCDate() + 1), i++) {
    const wd = d.getUTCDay();
    if (wd === 0 || (wd === 6 && !saturdayWorkday)) continue;
    const h = off.get(iso(d));
    n += h === undefined ? 1 : h ? 0.5 : 0;
  }
  return n;
}

export const WEEKDAY = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
export const weekday = (day: string) => WEEKDAY[new Date(`${day}T00:00:00Z`).getUTCDay()];
