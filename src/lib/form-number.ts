import { tx } from './tx';
import { getLang } from './i18n';
import { fail } from './fail';
import { parseNumber } from './number';

export function readNumber(raw: string | null | undefined): number | null {
  const n = parseNumber(raw, getLang());
  if (n !== null && !Number.isFinite(n)) fail(tx('Not a number: "{raw}". Example: 1250 or 1,250.5', { raw }));
  return n;
}
