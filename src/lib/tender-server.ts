import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import { loadRights } from './rights';
import type { Item, Tender } from './tender';

export async function loadTenders(s: SupabaseClient): Promise<Tender[]> {
  const { data, error } = await fetchAll<Tender>(() => s.from('v_td_tenders').select('*'));
  if (error) throw new Error(error.message);
  return data;
}
export async function loadTender(s: SupabaseClient, id: string): Promise<Tender | null> {
  const { data } = await s.from('v_td_tenders').select('*').eq('id', id).maybeSingle();
  return data as Tender | null;
}
export async function loadItems(s: SupabaseClient, tender: string): Promise<Item[]> {
  const { data, error } = await fetchAll<Item>(() => s.from('td_items').select('*').eq('tender_id', tender));
  if (error) throw new Error(error.message);
  return data.sort((a, b) => a.sort - b.sort || (a.code ?? '').localeCompare(b.code ?? '', 'tr', { numeric: true }));
}
/** What the person may do in this module; prices are a right of their own. */
export async function tenderRights(s: SupabaseClient) {
  const [mine, sees] = await Promise.all([loadRights(s, 'tender'), s.rpc('can_see_price')]);
  return { change: mine.has('tender.tenders.change'), decide: mine.has('tender.tenders.decide'), price: mine.has('tender.prices.change'), handover: mine.has('tender.handover.run'), sees: sees.data !== false };
}
