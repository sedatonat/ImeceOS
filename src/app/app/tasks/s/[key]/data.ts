import { notFound } from 'next/navigation';
import { requireActive } from '@/lib/session';
import type { Item, Space } from '@/lib/tasks';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';

/** Alan görünümleri (Özet, Liste, Takvim, Zaman çizelgesi, Raporlar) için ortak yükleme. */
export async function spaceData(rawKey: string, opts: { open?: boolean } = {}) {
  const { supabase, user, profile } = await requireActive();
  const cat = await loadCatalog(supabase);
  const { data: space } = await supabase.from('tm_spaces').select('*').eq('key', decodeURIComponent(rawKey).toUpperCase()).maybeSingle();
  if (!space) notFound();
  const sp = space as Space;
  let q = supabase.from('tm_items').select('*').eq('space_id', sp.id).is('archived_at', null);
  if (opts.open) q = q.is('resolved_at', null);
  const [{ data }, { P, people }] = await Promise.all([q.order('rank').limit(5000), loadPeople(supabase)]);
  return { supabase, user, profile, cat, sp, items: (data ?? []) as Item[], P, people };
}
