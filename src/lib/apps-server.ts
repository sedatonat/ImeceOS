import type { SupabaseClient } from '@supabase/supabase-js';
import { APPS, LEGACY_APPS } from './apps';
export { APPS, APP_GROUPS, appOfPath, appByKey } from './apps';

/** Firmanın kurulumda açtığı modüller (org_settings.enabled_apps). Tanım yoksa hepsi açık. */
export async function orgApps(supabase: SupabaseClient): Promise<string[]> {
  const { data } = await supabase.from('org_settings').select('value').eq('key', 'enabled_apps').maybeSingle();
  const v = data?.value;
  return Array.isArray(v) && v.length ? v.map(String).flatMap((k) => LEGACY_APPS[k] ?? [k]) : APPS.map((a) => a.key);
}
