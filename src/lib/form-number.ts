import { uiLang } from './tx';
import { fail } from './fail';
import { notNumber, parseNumber } from './number';

export function readNumber(raw: string | null | undefined): number | null {
  const n = parseNumber(raw, uiLang());
  if (n !== null && !Number.isFinite(n)) fail(notNumber(raw));
  return n;
}
