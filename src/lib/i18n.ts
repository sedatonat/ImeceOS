import { cookies } from 'next/headers';
import { tr } from './i18n-dict';

/** Arayüz dilleri: İngilizce (varsayılan) ve Türkçe (karar 13.12.2026; Arapça / RTL yok). */
export type Lang = 'tr' | 'en';
export const LANGS: Lang[] = ['tr', 'en'];
export function getLang(): Lang {
  return cookies().get('lang')?.value === 'tr' ? 'tr' : 'en';
}
/** Kullanıcı İngilizceyi kendi seçtiyse true. Ekranların çoğu henüz Türkçe olduğu için sayı okuma ve sayfa dili buna bakar. */
export const pickedEnglish = () => cookies().get('lang')?.value === 'en';

// Kodlar ve alan adları İngilizce; ekran metinleri Türkçe, seçiciyle İngilizce.
export function t(s: string, lang: Lang = getLang()) {
  return tr(s, lang);
}
