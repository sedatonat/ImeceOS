import Landing from '@/components/Landing';

export default function Home({ searchParams }: { searchParams: { hata?: string } }) {
  return <Landing error={searchParams.hata} />;
}
