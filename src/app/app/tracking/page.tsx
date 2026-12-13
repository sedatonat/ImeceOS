import { requireActive } from '@/lib/session';
import { loadLojistik } from '@/lib/lojistik';
import LojistikClient from './LojistikClient';

export const dynamic = 'force-dynamic';

export default async function Lojistik() {
  const { supabase } = await requireActive();
  const data = await loadLojistik(supabase);
  if (!data) return (
    <div className="p-10">
      <p className="kicker">Lojistik · araç takibi</p>
      <h1 className="mt-1 text-[22px] font-semibold">Lojistik tabloları henüz kurulmadı</h1>
      <p className="mt-2 max-w-xl text-sm text-muted">Supabase SQL Editor’da önce <code>supabase/migrations/0020_lojistik_arac_takibi.sql</code>, sonra <code>supabase/seed_lojistik.sql</code> çalıştırılmalı.</p>
    </div>);
  return <LojistikClient data={data} />;
}
