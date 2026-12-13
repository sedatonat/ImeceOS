import Landing from '@/components/Landing';
import { getLang } from '@/lib/i18n';

export default function Home({ searchParams }: { searchParams: { hata?: string } }) {
  return <Landing error={searchParams.hata} lang={getLang()} />;
}
