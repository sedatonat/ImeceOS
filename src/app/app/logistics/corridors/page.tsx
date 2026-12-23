import { loadTrips } from '@/lib/logistics-pages-server';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/supply-chain-server';
import Corridors from './Corridors';

export default async function Page() {
  const { supabase } = await requireActive();
  return <Corridors {...await loadTrips(supabase)} today={todayIst()} />;
}
