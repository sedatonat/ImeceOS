import type { SupabaseClient } from '@supabase/supabase-js';
import { APPS, orgApps } from './apps-server';
import { loadEff, modOfPath } from './perms';

/** The menu lines a person can open: the module runs in the company and the person's roles let them see it. */
export async function openPages(supabase: SupabaseClient, userId: string, role: string): Promise<{ href: string; label: string; app: string }[]> {
  const [on, eff] = await Promise.all([orgApps(supabase), loadEff(supabase, userId, role)]);
  return APPS.filter((a) => on.includes(a.key)).flatMap((a) => a.groups({}).flatMap((g) => g.items.map((it) => ({ href: it.href, label: it.label, app: a.name }))))
    .filter((it) => { const m = modOfPath(it.href.split('?')[0]); return !m || eff.mod(m.key).view; });
}
