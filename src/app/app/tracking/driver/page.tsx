import { canWrite } from '@/lib/rights';
import { tx } from '@/lib/tx';
import { requireActive } from '@/lib/session';
import { loadLojistik } from '@/lib/lojistik';
import SoforClient from './SoforClient';

export const dynamic = 'force-dynamic';

export default async function Sofor(props: { searchParams: Promise<{ t?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const data = await loadLojistik(supabase, { open: true });
  if (!data) return <div className="p-10 text-sm text-muted">{tx('Logistics tables are not set up yet')} (0020_lojistik_arac_takibi.sql).</div>;
  const may = await canWrite(supabase, ['lg_driver_report']);
  return <SoforClient data={data} initial={searchParams.t} canReport={may('lg_driver_report')} />;
}
