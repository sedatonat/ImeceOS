import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuctionFact, AuctionShare, InviteFact, MarketPrice, RfqWork } from './auction-links';
import { fetchAll } from './fetch-all';

const MISSING = new Set(['PGRST202', '42883']); // the database is older than the program
async function rows<T>(supabase: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T[]> {
  const { data, error } = await fetchAll<T>(() => supabase.rpc(fn, args), null);
  if (error && !MISSING.has((error as { code?: string }).code ?? '')) throw new Error(error.message);
  return error ? [] : data;
}
const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString();

/** Auctions of the last `days` days and all that are not finished, newest first. */
export const loadAuctions = (supabase: SupabaseClient, days = 365, only: { rfqs?: string[]; vendor?: string } = {}) => rows<AuctionFact>(supabase, 'rfq_auction_facts', { p_since: ago(days), p_rfqs: only.rfqs ?? null, p_vendor: only.vendor ?? null });
export const loadInviteFacts = (supabase: SupabaseClient, vendor?: string, days = 365) => rows<InviteFact>(supabase, 'rfq_invite_facts', { p_since: ago(days), p_vendor: vendor ?? null });
export const loadRfqWork = (supabase: SupabaseClient) => rows<RfqWork>(supabase, 'rfq_work');
export const loadMarketPrices = (supabase: SupabaseClient, days = 365) => rows<MarketPrice>(supabase, 'rfq_auction_prices', { p_since: ago(days) });
export async function loadAuctionShare(supabase: SupabaseClient, days = 365): Promise<AuctionShare | null> {
  const { data, error } = await supabase.rpc('rfq_auction_share', { p_since: ago(days) });
  if (error && !MISSING.has(error.code)) throw new Error(error.message);
  return error ? null : (data as AuctionShare);
}
