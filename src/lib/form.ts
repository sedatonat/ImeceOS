import { fail } from './fail';
import { readNumber } from './form-number';
import { tx } from './tx';
export const str = (f: FormData, k: string) => (f.get(k)?.toString().trim() || null);
export const num = (f: FormData, k: string) => readNumber(f.get(k)?.toString());
export const bool = (f: FormData, k: string) => f.get(k) === 'on' || f.get(k) === 'true';
/** A typed whole number with limits. Outside of them the save is refused: a typed number is never changed without a word. */
export function between(f: FormData, k: string, what: string, lo: number, hi = Infinity): number | null {
  const n = num(f, k);
  if (n === null || (Number.isInteger(n) && n >= lo && n <= hi)) return n;
  return fail(hi === Infinity ? tx('{what} must be a whole number, {a} or more.', { what, a: lo }) : tx('{what} must be a whole number between {a} and {b}.', { what, a: lo, b: hi }));
}
