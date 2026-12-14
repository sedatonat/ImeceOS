import { tx, L } from './tx';

export const VTYPE = L<[string, string, string][]>([
  ['supplier', 'Vendor', 'Sells material / equipment'],
  ['subcontractor', 'Subcontractor', 'Does labour work on site (registered entry)'],
  ['service_entry', 'Service · registered entry', 'Service with personnel on site (erection, maintenance)'],
  ['service', 'Service · no entry', 'Such as pest control, rented car, courier'],
]);
export const VSTATUS = L<[string, string, string][]>([['active', 'Active', 'text-ok'], ['candidate', 'Candidate · directory', 'text-muted'], ['passive', 'Passive', 'text-muted'], ['disabled', 'Disabled', 'text-warn'], ['blacklist', 'Blacklist', 'text-danger'], ['merged', 'Merged', 'text-muted']]);
export const PASSIVE_REASONS = L(['Did not fill in the technical evaluation', 'Does not quote', 'Quality problem', 'Delivery performance', 'Liquidation / bankruptcy (disabled)', 'Outside line of business', 'Duplicate record', 'Other']);

const CYR: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
const TR: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const STOP = /\b(a\.?s|ltd|sti|şti|san|sanayi|tic|ticaret|ve|ltd\.?\s?sti|llc|ooo|ооо|ао|зао|gmbh|co|inc|limited|insaat|inşaat|muhendislik|mühendislik|group|grup)\b\.?/g;
/** Name normalisation: lower case, Cyrillic→Latin, Turkish characters, company suffixes and punctuation removed. */
export function normName(s: string) {
  let t = s.toLocaleLowerCase('tr-TR').split('').map((c) => CYR[c] ?? TR[c] ?? c).join('');
  t = t.replace(/[“”"'`.,()\-–/&]+/g, ' ').replace(STOP, ' ').replace(/\s+/g, ' ').trim();
  return t;
}
function lev(a: string, b: string) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
export function similarity(a: string, b: string) { const x = normName(a), y = normName(b); if (!x || !y) return 0; if (x === y) return 1; return 1 - lev(x, y) / Math.max(x.length, y.length); }
/** Country specific tax number check. TR: VKN 10 digits or TCKN 11 digits. RU: ИНН 10/12 digits. */
export function taxCheck(country?: string | null, tax?: string | null): string | null {
  if (!tax) return null; const t = tax.replace(/\s/g, '');
  if (!country || country === 'TR' || /türk/i.test(country)) return /^\d{10}$|^\d{11}$/.test(t) ? null : tx('TR tax number must be 10 (VKN) or 11 (TCKN) digits');
  if (country === 'RU' || /rus/i.test(country)) return /^\d{10}$|^\d{12}$/.test(t) ? null : tx('RU ИНН must be 10 or 12 digits');
  return null;
}

// ───────── Vendor usability (W3-01) ─────────
// Same rule as the database function vendor_block_reason() (0092): status must be active (legacy 'approved' too)
// and the approval date, when filled, must not have passed. A blank approved_until counts as approved.
export type BlockReason = { kind: 'status'; status: string } | { kind: 'expired'; date: string };
export function vendorBlockReason(v: { status?: string | null; approved_until?: string | null }, today: string): BlockReason | null {
  const st = v.status ?? 'active';
  if (st !== 'active' && st !== 'approved') return { kind: 'status', status: st };
  if (v.approved_until && v.approved_until.slice(0, 10) < today) return { kind: 'expired', date: v.approved_until.slice(0, 10) };
  return null;
}
/** Short sentence for a block reason (status label from VSTATUS). */
export function blockText(r: BlockReason | null): string | null {
  if (!r) return null;
  if (r.kind === 'expired') return tx('Approval expired on {a}', { a: r.date });
  return tx('Status: {a}', { a: VSTATUS.find((x) => x[0] === r.status)?.[1] ?? r.status });
}
