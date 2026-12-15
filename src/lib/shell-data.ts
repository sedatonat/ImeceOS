import type { SupabaseClient } from '@supabase/supabase-js';

/** What every page needs (menu counts, company, modules, permissions), read in one request (0104). */
export type ShellData = {
  uid: string | null; org_id: string | null; org: { name: string } | null; modules: { module: string; enabled: boolean }[]; sees_price: boolean;
  user_roles: { role_name: string; project_id: string | null }[]; module_perms: any[]; field_perms: any[]; overrides: any[];
  counts: { mrOpen: number; mrWaiting: number; poOpen: number; rfqOpen: number; pending: number; notif: number; dccOpen: number; dccTasks: number };
};

// A server client lives for one request, so the frame and the page share one read. Returns null when the
// function is not installed yet; callers then read the tables one by one.
const read = new WeakMap<SupabaseClient, Promise<ShellData | null>>();
export function shellData(supabase: SupabaseClient): Promise<ShellData | null> {
  let p = read.get(supabase);
  if (!p) read.set(supabase, (p = Promise.resolve(supabase.rpc('shell_data')).then(({ data, error }) => (error ? null : (data as ShellData)), () => null)));
  return p;
}
