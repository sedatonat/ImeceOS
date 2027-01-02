import type { SupabaseClient } from '@supabase/supabase-js';

/** How far an order has been received; the database adds up its lines (0192). */
export type PoProgress = { po_id: string; lines: number; open: number; /** still to come and past the need date */ late: number; /** earliest need date of all lines */ ros: string | null; /** of the lines still to come */ open_ros: string | null; share: number };
/** All approved orders, or the named ones in any state. */
export async function loadPoProgress(s: SupabaseClient, ids: string[] | null = null): Promise<Map<string, PoProgress>> {
  if (ids && !ids.length) return new Map();
  const { data, error } = await s.rpc('po_progress', { p_pos: ids });
  if (error) throw new Error(error.message);
  return new Map(((data ?? []) as PoProgress[]).map((p) => [p.po_id, p]));
}

export type ExpeditingRow = { id: string; number: string; title: string | null; vendor_name: string | null; pct: number; ros: string | null; v_total: number; v_late: number; last: { created_at: string; risk: string | null; next_action_date: string | null; body: string | null } | null };
/** Approved orders with material still to come; a subcontract brings no material to chase. */
export async function loadExpediting(s: SupabaseClient): Promise<ExpeditingRow[]> {
  const { data, error } = await s.rpc('expediting_board');
  if (error) throw new Error(error.message);
  return (data ?? []) as ExpeditingRow[];
}
