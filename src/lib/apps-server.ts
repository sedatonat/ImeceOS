import type { SupabaseClient } from '@supabase/supabase-js';
import { APPS, withLeads } from './apps';
import { appOfModule } from './org';
import { shellData } from './shell-data';
export { APPS, APP_GROUPS, appOfPath, appByKey } from './apps';

/** Modules enabled in the current organisation (org_modules). If nothing is defined, all are enabled. */
export async function orgApps(supabase: SupabaseClient): Promise<string[]> {
  const d = await shellData(supabase);
  const { data: org } = d ? { data: null } : await supabase.rpc('current_org');
  const { data } = d ? { data: d.modules } : org ? await supabase.from('org_modules').select('module, enabled').eq('org_id', org) : { data: null };
  if (!data?.length) return APPS.map((a) => a.key);
  return withLeads(data.filter((m) => m.enabled).map((m) => appOfModule(m.module)));
}
