import { tx } from '@/lib/tx';
import { requireActive } from '@/lib/session';
import { loadLojistik } from '@/lib/lojistik';
import LojistikClient from './LojistikClient';

export const dynamic = 'force-dynamic';

export default async function Lojistik() {
  const { supabase } = await requireActive();
  const data = await loadLojistik(supabase, { open: true });
  if (!data) return (
    <div className="p-10">
      <p className="kicker">{tx('Logistics · vehicle tracking')}</p>
      <h1 className="mt-1 text-[22px] font-semibold">{tx('Logistics tables are not set up yet')}</h1>
      <p className="mt-2 max-w-xl text-sm text-muted">{tx('In the Supabase SQL Editor run, in this order:')} <code>supabase/migrations/0020_lojistik_arac_takibi.sql</code>, <code>supabase/seed_lojistik.sql</code></p>
    </div>);
  return <LojistikClient data={data} />;
}
