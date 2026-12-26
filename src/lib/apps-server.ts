import type { SupabaseClient } from '@supabase/supabase-js';
import { APPS, withLeads } from './apps';
import { appOfModule } from './org';
import { loadEff, modOfPath, PMODS } from './perms';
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

/** What the menu may show the reader: `hidden` = modules they may not view, `enabled` = modules they can enter (on for the company, and at least one page of the menu may be seen). */
export async function menuRights(supabase: SupabaseClient, uid: string, role: string) {
  const [eff, org] = await Promise.all([loadEff(supabase, uid, role), orgApps(supabase)]);
  const hidden: string[] = eff.restricted ? PMODS.filter((m) => !eff.mod(m.key).view).map((m) => m.key) : [];
  const enabled = APPS.filter((a) => org.includes(a.key) && a.groups({}).some((g) => g.items.some((it) => { const m = modOfPath(it.href.split('?')[0]); return !m || !hidden.includes(m.key); }))).map((a) => a.key);
  return { org, hidden, enabled };
}
