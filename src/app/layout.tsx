import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import '@fontsource-variable/geist/wght.css';
import './radius.css';
import './globals.css';
import FormStay from '@/components/FormStay';
import NumberBoxes from '@/components/NumberBoxes';
import VisitPing from '@/components/VisitPing';
import SiteTrack from '@/components/SiteTrack';
import { DIM_PALETTE, PALETTES } from '@/lib/palettes';
import { getLang } from '@/lib/i18n';
import { tx } from '@/lib/tx';

// Browser tab title and link preview follow the chosen language.
export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  const image = { url: `/og-${lang}.png`, width: 1200, height: 630, alt: tx('ImeceOS: İmece. Open source ERP for construction and EPC companies.') };
  return {
    title: 'İmece OS',
    description: tx('Open source ERP for construction and EPC companies.'),
    // Link preview: public/og-en.png or og-tr.png. Crawlers send no cookie; "?lang=tr" in the link picks Turkish.
    metadataBase: new URL('https://www.imeceos.app'),
    openGraph: { siteName: 'ImeceOS', type: 'website', locale: lang === 'tr' ? 'tr_TR' : 'en_US', images: [image] },
    twitter: { card: 'summary_large_image', images: [image] },
    robots: { index: false, follow: false },
    appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'ImeceOS' },
  };
}
export const viewport: Viewport = { themeColor: '#c9d0cc', viewportFit: 'cover' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies(), c = jar.get('pal')?.value ?? DIM_PALETTE;
  const pal = PALETTES.some((p) => c === p.key || c === p.key + 'Light') || c === DIM_PALETTE ? c : DIM_PALETTE;
  // Round 48 · U-25/U-26: density and motion preferences are applied on the server too (no jump on first paint).
  const dens = ['compact', 'normal', 'comfy'].includes(jar.get('dens')?.value ?? '') ? jar.get('dens')!.value : 'normal';
  const mot = jar.get('mot')?.value === 'off' ? 'off' : 'on';
  const lang = await getLang(); // client-side tx() reads this from <html lang>
  return (
    <html lang={lang} dir="ltr" data-palette={pal} data-density={dens} data-motion={mot}>
      {/* Must run before hydration, so a plain blocking script. */}
      {lang === 'tr' && <head><script src={`/api/i18n?v=${process.env.NEXT_PUBLIC_COMMIT_SHA || process.env.NEXT_PUBLIC_BUILD_TIME}`} /></head>}
      <body className="min-h-screen bg-canvas text-ink">{children}<FormStay /><NumberBoxes /><VisitPing /><SiteTrack /></body>
    </html>
  );
}
