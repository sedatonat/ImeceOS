import { loadTrips } from '@/lib/logistics-pages-server';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/supply-chain-server';
import FreightAnalysis from './FreightAnalysis';

export default async function Page() {
  const { supabase } = await requireActive();
  const { trips, projects } = await loadTrips(supabase);
  return <FreightAnalysis trips={trips} projects={projects} today={todayIst()} />;
}
