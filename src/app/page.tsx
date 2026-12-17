import type { Metadata } from 'next';
import Landing from '@/components/Landing';
import { getLang } from '@/lib/i18n';

// Only the landing page is open to search engines; the root layout keeps every other page closed.
// The EN/TR pairing is declared in sitemap.ts (Next drops "?lang=tr" from alternate link tags).
export const metadata: Metadata = { robots: { index: true, follow: true } };

export default function Home({ searchParams }: { searchParams: { hata?: string } }) {
  return <Landing error={searchParams.hata} lang={getLang()} />;
}
