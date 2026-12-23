import { notFound } from 'next/navigation';
import { requireActive } from '@/lib/session';
import type { Item, Space } from '@/lib/tasks';
import { loadCatalog, loadPeople } from '@/lib/tasks-server';

/** Shared loading for space views (Summary, List, Calendar, Timeline, Reports). */
export async function spaceData(rawKey: string, opts: { open?: boolean; archived?: boolean } = {}) {
  const { supabase, user, profile } = await requireActive();
  const cat = await loadCatalog(supabase);
  const { data: space } = await supabase.from('tm_spaces').select('*').eq('key', decodeURIComponent(rawKey).toUpperCase()).maybeSingle();
  if (!space) notFound();
  const sp = space as Space;
  let q = supabase.from('tm_items').select('*').eq('space_id', sp.id);
  q = opts.archived ? q.not('archived_at', 'is', null) : q.is('archived_at', null);
  if (opts.open) q = q.is('resolved_at', null);
  const [{ data }, { P, people }] = await Promise.all([(opts.archived ? q.order('archived_at', { ascending: false }) : q.order('rank')).limit(5000), loadPeople(supabase)]);
  return { supabase, user, profile, cat, sp, items: (data ?? []) as Item[], P, people };
}
