import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import './globals.css';
import { PALETTES } from '@/lib/palettes';
import { pickedEnglish } from '@/lib/i18n';

export const metadata: Metadata = {
  title: 'ImeceOS · İnşaat ve EPC firmaları için tek platform',
  description: 'İnşaat ve EPC firmaları için açık kaynak ERP.',
  // Bağlantı önizlemesi: görsel src/app/opengraph-image.png (tüm sayfalar).
  metadataBase: new URL('https://www.imeceos.app'),
  openGraph: { siteName: 'ImeceOS', type: 'website', locale: 'tr_TR' },
  twitter: { card: 'summary_large_image' },
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'ImeceOS' },
};
export const viewport: Viewport = { themeColor: '#151513', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const c = cookies().get('pal')?.value ?? 'classic';
  const pal = PALETTES.some((p) => c === p.key || c === p.key + 'Light') ? c : 'classic';
  // Kurul 48 · U-25/U-26: yoğunluk ve hareket tercihleri sunucuda da uygulanır (ilk çizimde zıplama olmasın).
  const dens = ['compact', 'normal', 'comfy'].includes(cookies().get('dens')?.value ?? '') ? cookies().get('dens')!.value : 'normal';
  const mot = cookies().get('mot')?.value === 'off' ? 'off' : 'on';
  // Menü ve karşılama kendi dilini `lang` ile taşır; kalan ekranlar Türkçe olduğundan büyük harf (İ) doğru kalsın.
  const lang = pickedEnglish() ? 'en' : 'tr';
  return (
    <html lang={lang} dir="ltr" data-palette={pal} data-density={dens} data-motion={mot}>
      <body className="min-h-screen bg-canvas text-ink">{children}</body>
    </html>
  );
}
