import { loadTrips } from '@/lib/logistics-pages-server';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/supply-chain-server';
import DocumentCheck from './DocumentCheck';

export default async function Page() {
  const { supabase } = await requireActive();
  return <DocumentCheck {...await loadTrips(supabase)} today={todayIst()} />;
}
