import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import './globals.css';
import { PALETTES } from '@/lib/palettes';
import { getLang } from '@/lib/i18n';
import { tx } from '@/lib/tx';

// Browser tab title and link preview follow the chosen language.
export function generateMetadata(): Metadata {
  return {
    title: tx('ImeceOS · One platform for construction and EPC companies'),
    description: tx('Open source ERP for construction and EPC companies.'),
    // Link preview: image src/app/opengraph-image.png (all pages).
    metadataBase: new URL('https://www.imeceos.app'),
    openGraph: { siteName: 'ImeceOS', type: 'website', locale: getLang() === 'tr' ? 'tr_TR' : 'en_US' },
    twitter: { card: 'summary_large_image' },
    robots: { index: false, follow: false },
    appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'ImeceOS' },
  };
}
export const viewport: Viewport = { themeColor: '#151513', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const c = cookies().get('pal')?.value ?? 'classic';
  const pal = PALETTES.some((p) => c === p.key || c === p.key + 'Light') ? c : 'classic';
  // Round 48 · U-25/U-26: density and motion preferences are applied on the server too (no jump on first paint).
  const dens = ['compact', 'normal', 'comfy'].includes(cookies().get('dens')?.value ?? '') ? cookies().get('dens')!.value : 'normal';
  const mot = cookies().get('mot')?.value === 'off' ? 'off' : 'on';
  const lang = getLang(); // client-side tx() reads this from <html lang>
  return (
    <html lang={lang} dir="ltr" data-palette={pal} data-density={dens} data-motion={mot}>
      {/* Must run before hydration, so a plain blocking script. */}
      {lang === 'tr' && <head><script src={`/api/i18n?v=${process.env.NEXT_PUBLIC_COMMIT_SHA || process.env.NEXT_PUBLIC_BUILD_TIME}`} /></head>}
      <body className="min-h-screen bg-canvas text-ink">{children}</body>
    </html>
  );
}
