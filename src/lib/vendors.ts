export const VTYPE: [string, string, string][] = [
  ['supplier', 'Tedarikçi', 'Malzeme / ekipman satar'],
  ['subcontractor', 'Taşeron', 'Sahada işçilikli iş yapar (resmî girişli)'],
  ['service_entry', 'Hizmet · resmî girişli', 'Sahada personeli olan hizmet (montaj, servis)'],
  ['service', 'Hizmet · girişsiz', 'İlaçlama, kiralık araç, kargo gibi'],
];
export const VSTATUS: [string, string, string][] = [['active', 'Aktif', 'text-ok'], ['candidate', 'Aday · rehber', 'text-muted'], ['passive', 'Pasif', 'text-muted'], ['disabled', 'Devre dışı', 'text-warn'], ['blacklist', 'Kara liste', 'text-danger'], ['merged', 'Birleştirildi', 'text-muted']];
export const PASSIVE_REASONS = ['Teknik değerlendirmeyi doldurmadı', 'Teklif vermiyor', 'Kalite sorunu', 'Teslim performansı', 'Tasfiye / iflas (devre dışı)', 'Faaliyet alanı dışı', 'Mükerrer kayıt', 'Diğer'];

const CYR: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
const TR: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const STOP = /\b(a\.?s|ltd|sti|şti|san|sanayi|tic|ticaret|ve|ltd\.?\s?sti|llc|ooo|ооо|ао|зао|gmbh|co|inc|limited|insaat|inşaat|muhendislik|mühendislik|group|grup)\b\.?/g;
/** Ad normalleştirme: küçük harf, Kiril→Latin, Türkçe karakter, şirket türü ekleri ve noktalama atılır. */
export function normName(s: string) {
  let t = s.toLocaleLowerCase('tr-TR').split('').map((c) => CYR[c] ?? TR[c] ?? c).join('');
  t = t.replace(/[“”"'`.,()\-–/&]+/g, ' ').replace(STOP, ' ').replace(/\s+/g, ' ').trim();
  return t;
}
function lev(a: string, b: string) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
export function similarity(a: string, b: string) { const x = normName(a), y = normName(b); if (!x || !y) return 0; if (x === y) return 1; return 1 - lev(x, y) / Math.max(x.length, y.length); }
/** Ülkeye özel vergi no doğrulaması. TR: VKN 10 hane veya TCKN 11 hane. RU: ИНН 10/12 hane. */
export function taxCheck(country?: string | null, tax?: string | null): string | null {
  if (!tax) return null; const t = tax.replace(/\s/g, '');
  if (!country || country === 'TR' || /türk/i.test(country)) return /^\d{10}$|^\d{11}$/.test(t) ? null : 'TR vergi no 10 (VKN) veya 11 (TCKN) haneli olmalı';
  if (country === 'RU' || /rus/i.test(country)) return /^\d{10}$|^\d{12}$/.test(t) ? null : 'RU ИНН 10 veya 12 haneli olmalı';
  return null;
}
