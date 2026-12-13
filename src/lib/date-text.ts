/** 1996-01-24 → 24.01.1996 */
export const isoToText = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');

/** "24.01.1996", "24-1-96", "24011996" → 1996-01-24; empty if invalid. */
export function textToIso(text: string): string {
  const t = text.trim();
  const m = /^(\d{1,2})[.\- ](\d{1,2})[.\- ](\d{2}|\d{4})$/.exec(t) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(t);
  if (!m) return '';
  const d = Number(m[1]), mo = Number(m[2]);
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const x = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1900 || x.getUTCFullYear() !== y || x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== d) return '';
  return x.toISOString().slice(0, 10);
}
