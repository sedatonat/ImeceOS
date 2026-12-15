import type { SupabaseClient } from '@supabase/supabase-js';
import { L, tx } from './tx';
import { roleLabel } from './approval';

/** Ordering more than the approved requisition (0099). The database decides; this only names things. */
export type Approver = 'preparer' | 'manager' | 'chain' | 'none';
export type Tier = { upto: number | null; approver: Approver };
export const DEFAULT_TIERS: Tier[] = [{ upto: 5, approver: 'preparer' }, { upto: 10, approver: 'manager' }, { upto: null, approver: 'chain' }];
export const APPROVERS = L<[Approver, string][]>([
  ['preparer', 'Order preparer'], ['manager', 'Preparer\'s manager'], ['chain', 'Everyone in the order approval chain'], ['none', 'Not allowed'],
]);
export const stepLabel = (kind: string, role?: string | null) =>
  kind === 'preparer' ? tx('Order preparer') : kind === 'manager' ? tx('Preparer\'s manager') : kind === 'role' ? roleLabel(role ?? '') : tx('Organisation administrator');

/** No policy row = switch on. */
export async function overageEnabled(s: SupabaseClient) {
  const { data } = await s.from('po_overage_policy').select('enabled').maybeSingle();
  return data?.enabled ?? true;
}

/** Tier rows of the settings form; empty rows (no approver) are dropped. */
export function readTiers(rows: { upto: number | null; approver: string | null }[]): Tier[] {
  return rows.filter((r) => r.approver).map((r) => ({ upto: r.upto, approver: r.approver as Approver }));
}
