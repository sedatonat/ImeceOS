import { loadGate, loadTrips } from '@/lib/logistics-pages-server';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/supply-chain-server';
import SiteGate from './SiteGate';

export default async function Page() {
  const { supabase } = await requireActive();
  const today = todayIst();
  const [gate, { trips, projects }] = await Promise.all([loadGate(supabase, today), loadTrips(supabase)]);
  return <SiteGate {...gate} trips={trips} projects={projects} today={today} />;
}
