import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import './globals.css';
import { PALETTES } from '@/lib/palettes';
import { getLang, isRtl } from '@/lib/i18n';

export const metadata: Metadata = {
  title: 'ImeceOS · İnşaat ve EPC firmaları için tek platform',
  description: 'Satın almayı WPS’ten yönet: talep, teklif, sipariş, sevkiyat, ambar ve maliyet tek yerde.',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'ImeceOS' },
};
export const viewport: Viewport = { themeColor: '#0b0f1a', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const c = cookies().get('pal')?.value ?? 'classic';
  const pal = PALETTES.some((p) => c === p.key || c === p.key + 'Light') ? c : 'classic';
  // Kurul 48 · U-25/U-26: yoğunluk ve hareket tercihleri sunucuda da uygulanır (ilk çizimde zıplama olmasın).
  const dens = ['compact', 'normal', 'comfy'].includes(cookies().get('dens')?.value ?? '') ? cookies().get('dens')!.value : 'normal';
  const mot = cookies().get('mot')?.value === 'off' ? 'off' : 'on';
  const lang = getLang(); // U-29: Arapça seçilince sayfa sağdan sola
  return (
    <html lang={lang} dir={isRtl(lang) ? 'rtl' : 'ltr'} data-palette={pal} data-density={dens} data-motion={mot}>
      <body className="min-h-screen bg-canvas text-ink">{children}</body>
    </html>
  );
}
