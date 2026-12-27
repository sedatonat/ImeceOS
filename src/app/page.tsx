import type { Metadata } from 'next';
import Landing from '@/components/Landing';
import LandingAbout from '@/components/LandingAbout';
import { getLang } from '@/lib/i18n';

const SEO = {
  en: { title: 'ImeceOS · Free Open Source ERP for Construction & EPC', description: 'Free, open source ERP for construction and EPC companies: procurement, warehouse, site, quality, documents and finance. Apache 2.0, self-hosted.' },
  tr: { title: 'ImeceOS · İnşaat ve EPC için Ücretsiz Açık Kaynak ERP', description: 'İnşaat ve EPC firmaları için ücretsiz, açık kaynak ERP: satınalma, ambar, saha, kalite, doküman ve finans. Apache 2.0, kendi hesabınızda çalışır.' },
};

// Only the landing page is open to search engines; the root layout keeps every other page closed.
// The EN/TR pairing is declared in sitemap.ts (Next drops "?lang=tr" from alternate link tags).
export async function generateMetadata(): Promise<Metadata> {
  return { ...SEO[await getLang()], robots: { index: true, follow: true } };
}

export default async function Home(props: { searchParams: Promise<{ hata?: string }> }) {
  const searchParams = await props.searchParams;
  const lang = await getLang();
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'ImeceOS', url: 'https://www.imeceos.app/',
    applicationCategory: 'BusinessApplication', operatingSystem: 'Web', description: SEO[lang].description,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, license: 'https://www.apache.org/licenses/LICENSE-2.0',
    sameAs: ['https://github.com/sedatonat/ImeceOS'],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Landing error={searchParams.hata} lang={lang} />
      <LandingAbout lang={lang} />
    </>
  );
}
