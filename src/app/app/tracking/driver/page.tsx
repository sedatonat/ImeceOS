import { requireActive } from '@/lib/session';
import { loadLojistik } from '@/lib/lojistik';
import SoforClient from './SoforClient';

export const dynamic = 'force-dynamic';

export default async function Sofor({ searchParams }: { searchParams: { t?: string } }) {
  const { supabase } = await requireActive();
  const data = await loadLojistik(supabase);
  if (!data) return <div className="p-10 text-sm text-muted">Lojistik tabloları henüz kurulmadı (0020_lojistik_arac_takibi.sql).</div>;
  return <SoforClient data={data} initial={searchParams.t} />;
}
