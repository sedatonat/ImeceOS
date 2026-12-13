import { cookies } from 'next/headers';

/** UI languages: English (default) and Turkish (decision of 13.12.2026; no Arabic / RTL). */
export type Lang = 'tr' | 'en';
export function getLang(): Lang {
  return cookies().get('lang')?.value === 'tr' ? 'tr' : 'en';
}
