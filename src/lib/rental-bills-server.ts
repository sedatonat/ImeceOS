import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Bill, BillLine, Due, Rental } from './rental-bills';

const n = (r: any, ...k: string[]) => { for (const x of k) if (r[x] !== null && r[x] !== undefined) r[x] = Number(r[x]); return r; };

export async function loadDues(s: SupabaseClient, period: string): Promise<Due[]> {
  const { data, error } = await s.rpc('eq_rental_due', { p_period: period });
  if (error) throw error;
  return ((data ?? []) as any[]).map((r) => n(r, 'days', 'month_days', 'work_h', 'idle_h', 'down_h', 'down_days', 'slips', 'no_slip', 'extra_days', 'due'));
}
export const loadRentals = async (s: SupabaseClient): Promise<Rental[]> =>
  ((await fetchAll(() => s.from('eq_rentals').select('id, number, description, asset_id, vendor_id, project_id, rate, rate_basis, currency, standby_pct'))).data ?? []).map((r: any) => n(r, 'rate', 'standby_pct'));
/** Invoices since a month, with their lines. */
export async function loadBills(s: SupabaseClient, since: string): Promise<Bill[]> {
  const [{ data }, lines] = await Promise.all([
    s.from('eq_rental_bills').select('id, vendor_id, project_id, period, invoice_id, invoice_no, invoice_date, received_on, due_date, object_by, currency, amount, vat_pct, status, objected, claim_id, note, created_at').or(`period.gte.${since},status.eq.open`).order('received_on', { ascending: false }).limit(1000),
    fetchAll(() => s.from('eq_rental_bill_lines').select('bill_id, rental_id, amount, accepted, reason, due_amount, objected').order('bill_id'), 'rental_id'),
  ]);
  const by = new Map<string, BillLine[]>();
  for (const l of (lines.data ?? []) as any[]) by.set(l.bill_id, [...(by.get(l.bill_id) ?? []), n(l, 'amount', 'accepted', 'due_amount', 'objected')]);
  return ((data ?? []) as any[]).map((b) => ({ ...n(b, 'amount', 'vat_pct', 'objected'), lines: by.get(b.id) ?? [] }));
}
