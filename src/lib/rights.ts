import type { SupabaseClient } from '@supabase/supabase-js';

/** The permission names the signed-in person holds in one module (0141). Pages hide buttons with it; the database decides again on every action. */
export async function loadRights(s: SupabaseClient, module: string): Promise<Set<string>> {
  const { data } = await s.rpc('core_my_rights', { p_module: module });
  return new Set((data ?? []) as string[]);
}
