import type { SupabaseClient } from '@supabase/supabase-js';
import { fail } from './fail';
import { tx } from './tx';

/** Someone who cannot see prices cannot do an action that works with amounts: the total would be 0 and approval steps skipped. */
export async function requirePrice(supabase: SupabaseClient) {
  const { data } = await supabase.rpc('can_see_price');
  if (data !== true) fail(tx('You need the "View prices and amounts" permission for this action.'));
}
