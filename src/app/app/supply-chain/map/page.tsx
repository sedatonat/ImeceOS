import { requireActive } from '@/lib/session';
import { loadOpenTrips } from '@/lib/supply-chain-server';
import { todayIst } from '@/lib/day';
import TripMap from './TripMap';

/** Where is the material right now: vehicles at their last reported position, sites, arrivals of the next three weeks. */
export default async function SupplyMap() {
  const { supabase } = await requireActive();
  const today = todayIst();
  return <TripMap today={today} {...await loadOpenTrips(supabase, today)} />;
}
