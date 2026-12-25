import { getLang } from './i18n';
import { fail } from './fail';
import { notNumber, parseNumber } from './number';

export function readNumber(raw: string | null | undefined): number | null {
  const n = parseNumber(raw, getLang());
  if (n !== null && !Number.isFinite(n)) fail(notNumber(raw));
  return n;
}
