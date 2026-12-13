import type { SupabaseClient } from '@supabase/supabase-js';
import { APPS } from './apps';
import { appOfModule } from './org';
export { APPS, APP_GROUPS, appOfPath, appByKey } from './apps';

/** Modules enabled in the current organisation (org_modules). If nothing is defined, all are enabled. */
export async function orgApps(supabase: SupabaseClient): Promise<string[]> {
  const { data: org } = await supabase.rpc('current_org');
  const { data } = org ? await supabase.from('org_modules').select('module, enabled').eq('org_id', org) : { data: null };
  if (!data?.length) return APPS.map((a) => a.key);
  return data.filter((m) => m.enabled).map((m) => appOfModule(m.module));
}
