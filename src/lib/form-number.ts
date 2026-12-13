import { pickedEnglish } from './i18n';
import { fail } from './fail';
import { parseNumber } from './number';

export function readNumber(raw: string | null | undefined): number | null {
  const n = parseNumber(raw, pickedEnglish() ? 'en' : 'tr');
  if (n !== null && !Number.isFinite(n)) fail(`Sayı anlaşılamadı: "${raw}". Örnek: 1250 ya da 1.250,5`);
  return n;
}
