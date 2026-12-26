import type { SupabaseClient } from '@supabase/supabase-js';

/** The permission names the signed-in person holds in one module (0141). Pages hide buttons with it; the database decides again on every action. */
export async function loadRights(s: SupabaseClient, module: string): Promise<Set<string>> {
  const { data } = await s.rpc('core_my_rights', { p_module: module });
  return new Set((data ?? []) as string[]);
}

/** Whether the person may write a record type at all (0176), so that a screen does not offer what would be refused. If the question fails, the button stays: the database decides again. */
export async function canWrite(s: SupabaseClient, tables: string[], project?: string | null): Promise<(table: string) => boolean> {
  const { data, error } = await s.rpc('core_can_write', { p_tables: tables, p_project: project ?? null });
  if (error || !data) return () => true;
  const open = new Set(data as string[]);
  return (table) => open.has(table);
}
