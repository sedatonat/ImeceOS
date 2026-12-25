import { fail } from './fail';
import { getLang } from './i18n';
import { readNumber } from './form-number';
import { numberInput, parseMoney } from './number';
import { tx } from './tx';
export const str = (f: FormData, k: string) => (f.get(k)?.toString().trim() || null);
export const num = (f: FormData, k: string) => readNumber(f.get(k)?.toString());
/** A typed amount of money: it has two decimals at most, so "100.000" and "100,000" are both a hundred thousand, whatever the language. What cannot be read is refused like in num(). */
export const moneyIn = (f: FormData, k: string) => parseMoney(f.get(k)?.toString(), getLang()) ?? num(f, k);
export const bool = (f: FormData, k: string) => f.get(k) === 'on' || f.get(k) === 'true';
/** A typed whole number with limits. Outside of them the save is refused: a typed number is never changed without a word. */
export function between(f: FormData, k: string, what: string, lo: number, hi = Infinity): number | null {
  const n = num(f, k);
  if (n === null || (Number.isInteger(n) && n >= lo && n <= hi)) return n;
  return fail(hi === Infinity ? tx('{what} must be a whole number, {a} or more.', { what, a: lo }) : tx('{what} must be a whole number between {a} and {b}.', { what, a: lo, b: hi }));
}
/** The same for a figure that may have decimals: a volume, litres per hour, a percentage. */
export function within(f: FormData, k: string, what: string, lo: number, hi: number): number | null {
  const n = num(f, k);
  return n === null || (n >= lo && n <= hi) ? n : fail(tx('{what} must lie between {a} and {b}.', { what, a: numberInput(lo), b: numberInput(hi) }));
}
