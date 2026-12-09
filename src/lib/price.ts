import type { SupabaseClient } from '@supabase/supabase-js';
import { fail } from './fail';

/** Fiyatı göremeyen biri tutarla çalışan bir işlem yapamaz: toplam 0 hesaplanır, onay adımları atlanırdı. */
export async function requirePrice(supabase: SupabaseClient) {
  const { data } = await supabase.rpc('can_see_price');
  if (data !== true) fail('Bu işlem için "Fiyat ve tutarları gör" yetkisi gerekir.');
}
