// Reads a typed number. Turkish: 1.234,56 · English: 1,234.56.
// Returns null for empty input and NaN when the meaning cannot be known (never guess money).
export function parseNumber(raw: string | null | undefined, lang: 'tr' | 'en' = 'tr'): number | null {
  const v = (raw ?? '').replace(/\s/g, '');
  if (!v) return null;
  if (!/^[+-]?[\d.,]+$/.test(v) || !/\d/.test(v)) return NaN;
  const sign = v.startsWith('-') ? -1 : 1;
  const s = v.replace(/^[+-]/, '');
  const seps = s.match(/[.,]/g) ?? [];
  if (!seps.length) return sign * Number(s);
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const grouped = (x: string, sep: string) => new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`).test(x);
  if (new Set(seps).size === 2) {
    const dec = s[last], group = dec === '.' ? ',' : '.';
    const head = s.slice(0, last), tail = s.slice(last + 1);
    return grouped(head, group) && /^\d*$/.test(tail) ? sign * Number(`${head.split(group).join('')}.${tail}`) : NaN;
  }
  const sep = seps[0] as string;
  if (seps.length > 1) return grouped(s, sep) ? sign * Number(s.split(sep).join('')) : NaN;
  const groupSep = lang === 'tr' ? '.' : ',';
  if (sep === groupSep && grouped(s, sep) && !s.startsWith('0')) {
    return s.endsWith('0') ? sign * Number(s.split(sep).join('')) : NaN; // 1.250 = 1250; 1.125 could be either
  }
  return sign * Number(s.replace(',', '.'));
}

/** A stored value put back into a text box, so that reading it again cannot change it. */
export const numberInput = (v: number | string | null | undefined) =>
  v === null || v === undefined ? '' : String(v).replace(/(\.\d{3})$/, '$10');
