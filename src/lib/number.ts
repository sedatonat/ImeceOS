import { tx, uiLang, type Lang } from './tx';

// Reads a typed number, by default in the reader's language. Turkish: 1.234,56 · English: 1,234.56.
// Returns null for empty input and NaN when the meaning cannot be known (never guess money).
export function parseNumber(raw: string | null | undefined, lang: Lang = uiLang()): number | null {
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

/** "27,016" may mean two numbers: 27016 and 27.016. Null when a typed text has only one meaning, or none. */
export function twoMeanings(raw: string | null | undefined): [number, number] | null {
  const v = (raw ?? '').replace(/\s/g, '');
  return /^[+-]?[1-9]\d{0,2}[.,]\d{3}$/.test(v) ? [Number(v.replace(/[.,]/g, '')), Number(v.replace(',', '.'))] : null;
}

/** What is said when a typed number cannot be read, or could mean two numbers. */
export function notNumber(raw: string | null | undefined): string {
  const two = twoMeanings(raw), dec = uiLang() === 'tr' ? ',' : '.';
  return two ? tx('"{raw}" can mean {a} or {b}. Write the one you mean.', { raw, a: String(two[0]), b: (raw ?? '').trim().replace(/[.,]/, dec) }) : tx('Not a number: "{raw}". Example: 1250 or 1,250.5', { raw });
}

/** An amount of money has at most two decimals, so "283.125" can only be 283125. Empty or unreadable text gives null. */
export function parseMoney(raw: string | null | undefined, lang: Lang = uiLang()): number | null {
  const v = (raw ?? '').replace(/\s/g, '');
  if (/^[+-]?[1-9]\d{0,2}([.,]\d{3})+$/.test(v)) return Number(v.replace(/[.,]/g, ''));
  const n = parseNumber(v, lang);
  return n === null || Number.isNaN(n) ? null : n;
}

/** A percentage, a rate of exchange or a size in millimetres never has a thousands separator: "7.112" and "7,112" are the same. NaN when it is no number. */
export function parseSmall(raw: string | null | undefined): number | null {
  const v = (raw ?? '').replace(/\s/g, '');
  if (v.includes('.') && v.includes(',')) return parseNumber(v); // 1,200.00, as the box itself writes it
  return !v ? null : /^[+-]?\d*[.,]?\d+$/.test(v) ? Number(v.replace(',', '.')) : NaN;
}

/** A typed amount in the reader's language; 0 when it is empty or cannot be read. */
export const amountOf = (v: unknown) => { const n = typeof v === 'number' ? v : parseNumber(String(v ?? '')); return n !== null && n > 0 ? n : 0; };
/** What is wrong with the first typed amount that cannot be read, so that no form leaves with a wrong quantity. */
export const unreadable = (...typed: unknown[]) => { const x = typed.find((v) => typeof v === 'string' && Number.isNaN(parseNumber(v))); return x === undefined ? '' : notNumber(x as string); };

/** How a file writes its numbers: a spreadsheet separates cells with ";" where the decimal sign is a comma, and with "," where it is a point. Cells copied from a table (tabs) are read like typed text. */
export function fileLang(text: string): Lang {
  const head = text.split('\n', 1)[0];
  return head.includes(';') ? 'tr' : head.includes('\t') || !head.includes(',') ? uiLang() : 'en';
}

/** A number as text that reads the same in every language (for a saved filter): 12.125 becomes "12.1250". */
export const plainNumber = (n: number) => String(n).replace(/(\.\d{3})$/, '$10');

/** A stored value put into a text box as the reader writes it, so that saving it again cannot change or refuse it. */
export const numberInput = (v: number | string | null | undefined, lang: Lang = uiLang()) => {
  const s = String(v ?? '');
  return lang === 'tr' && /^-?\d*\.\d+$/.test(s) ? s.replace('.', ',') : s;
};
