/** ISO 6346 container number: owner code (3 letters) + category (U, J, Z, R) + 6-digit serial + check digit. Pure; mirrors iso6346_valid() in 0095. */
const PATTERN = /^[A-Z]{3}[UJZR]\d{7}$/;

/** Upper case, spaces and dashes removed. */
export const normalizeContainerNo = (no: string | null | undefined) => (no ?? '').toUpperCase().replace(/[\s-]/g, '');

/** Letter values start at A = 10 and skip multiples of 11 (11, 22, 33). */
function charValue(ch: string): number {
  if (/\d/.test(ch)) return Number(ch);
  const v = ch.charCodeAt(0) - 65 + 10;
  return v + Math.floor((v - 1) / 10);
}

/** Check digit for the first 10 characters (owner + category + serial); null when they are not in that shape. */
export function checkDigit(no10: string): number | null {
  const s = normalizeContainerNo(no10).slice(0, 10);
  if (!/^[A-Z]{3}[UJZR]\d{6}$/.test(s)) return null;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += charValue(s[i]) * 2 ** i;
  return (sum % 11) % 10;
}

export function isValid(no: string | null | undefined): boolean {
  const s = normalizeContainerNo(no);
  if (!PATTERN.test(s)) return false;
  return checkDigit(s) === Number(s[10]);
}
