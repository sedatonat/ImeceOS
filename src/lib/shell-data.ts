import type { SupabaseClient } from '@supabase/supabase-js';

/** What every page needs (menu counts, company, modules, permissions), read in one request (0104). */
export type ShellData = {
  uid: string | null; org_id: string | null; org: { name: string } | null; modules: { module: string; enabled: boolean }[]; sees_price: boolean;
  user_roles: { role_name: string; project_id: string | null }[]; module_perms: any[]; field_perms: any[]; overrides: any[];
  my_orgs?: string[]; org_admin?: boolean; // 0106
  counts: { mrOpen: number; mrWaiting: number; poOpen: number; rfqOpen: number; pending: number; notif: number; dccOpen: number; dccTasks: number; msg?: number; decide?: number };
};

// A server client lives for one request, so the frame and the page share one read. Returns null when the
// function is not installed yet; callers then read the tables one by one. When the database is only busy
// (time-out) it is asked once more first: 18 separate reads at that moment would make it busier.
const MISSING = new Set(['PGRST202', '42883']);
async function load(supabase: SupabaseClient): Promise<ShellData | null> {
  for (let i = 0; i < 2; i++) {
    const { data, error } = await supabase.rpc('shell_data');
    if (!error) return data as ShellData;
    if (MISSING.has(error.code)) return null;
  }
  return null;
}
const read = new WeakMap<SupabaseClient, Promise<ShellData | null>>();
export function shellData(supabase: SupabaseClient): Promise<ShellData | null> {
  let p = read.get(supabase);
  if (!p) read.set(supabase, (p = load(supabase).catch(() => null)));
  return p;
}
