import { tx } from '@/lib/tx';
import { requireActive } from '@/lib/session';
import { loadLojistik, loadHistory } from '@/lib/lojistik';
import HistoryClient from './HistoryClient';

export const dynamic = 'force-dynamic';

export default async function Gecmis(props: { searchParams: Promise<{ t?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const data = await loadLojistik(supabase);
  if (!data) return <div className="p-10 text-sm text-muted">{tx('Logistics tables are not set up yet')} (0020_lojistik_arac_takibi.sql).</div>;
  const trip = data.trips.find((t) => t.code === searchParams.t) ?? data.trips.find((t) => t.status === 'IN_TRANSIT') ?? data.trips[0];
  const events = await loadHistory(supabase, trip.code);
  const trips = data.trips.map((t) => ({ code: t.code, project: t.project, status: t.status, load_type: t.load_type, plate: t.vehicle.plate, driver: t.driver.name, carrier: t.vehicle.carrier }))
    .sort((a, b) => a.plate.localeCompare(b.plate, 'tr'));
  return <HistoryClient trips={trips} trip={trip} events={events} />;
}
