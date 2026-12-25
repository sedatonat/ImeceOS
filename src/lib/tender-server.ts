import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import { loadRights } from './rights';
import type { Item, Rates, Tender } from './tender';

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
/** Lines of won bids whose real cost is known (0166), for the estimator of the next one. */
export async function loadKnown(s: SupabaseClient): Promise<{ tender: string; title: string; item: Item; rates: Rates; real: number }[]> {
  const { data } = await s.from('td_actuals').select('unit_cost, td_items!inner(*)').order('item_id').limit(1000), rows = (data ?? []) as any[];
  if (!rows.length) return [];
  const { data: own } = await s.from('v_td_tenders').select('id, title, labour_rate, overhead_pct, risk_pct, profit_pct').in('id', [...new Set(rows.map((r) => r.td_items.tender_id as string))]), by = new Map((own ?? []).map((t: any) => [t.id as string, t]));
  return rows.filter((r) => by.has(r.td_items.tender_id)).map((r) => { const t = by.get(r.td_items.tender_id)!; return { tender: t.id, title: t.title, item: r.td_items, rates: t, real: Number(r.unit_cost) }; });
}
/** What the person may do in this module; prices are a right of their own. */
export async function tenderRights(s: SupabaseClient) {
  const [mine, sees] = await Promise.all([loadRights(s, 'tender'), s.rpc('can_see_price')]);
  return { change: mine.has('tender.tenders.change'), decide: mine.has('tender.tenders.decide'), price: mine.has('tender.prices.change'), handover: mine.has('tender.handover.run'), sees: sees.data !== false };
}
