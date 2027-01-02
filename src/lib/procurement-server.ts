import type { SupabaseClient } from '@supabase/supabase-js';
import { requireActive } from './session';
import { loadSupply } from './supply-chain-server';
import type { Station } from './supply-chain';
import type { Category, Material, VendorRow } from './procurement';

const MISSING = new Set(['PGRST202', '42883']);
/** Result of a read function; null until its migration is installed. */
async function read<T>(supabase: SupabaseClient, fn: string): Promise<T | null> {
  const { data, error } = await supabase.rpc(fn);
  if (error && !MISSING.has(error.code)) throw new Error(error.message);
  return error ? null : (data as T);
}
export const loadVendors = (supabase: SupabaseClient) => read<{ vendors: VendorRow[]; categories: Category[] }>(supabase, 'procurement_vendors');
export const loadPrices = (supabase: SupabaseClient) => read<{ materials: Material[]; savings: { month: string; est: number; act: number }[] }>(supabase, 'procurement_prices');

/** Lines of the chain, plus whether this person may hand them to another buyer. */
export async function loadBuyerWork(stations: Station[]) {
  const { supabase } = await requireActive();
  const [d, { data: org }] = await Promise.all([loadSupply(stations), supabase.rpc('current_org')]);
  const { data: may } = await supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.mr.change' });
  return { ...d, canAssign: !!may && d.lines.some((l) => l.buyer_id) };
}
