import { loadTrips } from '@/lib/logistics-pages-server';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/supply-chain-server';
import ArrivalCalendar from './ArrivalCalendar';

export default async function Page() {
  const { supabase } = await requireActive();
  return <ArrivalCalendar {...await loadTrips(supabase)} today={todayIst()} />;
}
