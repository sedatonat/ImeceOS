import { createHash } from 'node:crypto';
import { fail } from './fail';
import { tx } from './tx';

/*
 * Two people editing the same record: the form carries a fingerprint of the values it was opened with
 * (hidden `_stamp`); if the record changed in the meantime the save is refused instead of silently
 * overwriting the other person's work. Page and action call the same function, so both read alike.
 */
export async function formStamp(supabase: any, table: string, id: string, columns: string): Promise<string> {
  const { data } = await supabase.from(table).select(columns).eq(table === 'hakedis_lines' ? 'hakedis_id' : 'id', id).order('id');
  return createHash('sha1').update(JSON.stringify(data ?? [])).digest('hex');
}

export const STAMP = {
  po: 'title, remarks, vendor_id, currency, budget_item, bidding_type, sole_reason, delivery_place, delivery_date, retention_pct, advance_pct, print_template',
  mr: 'title, remarks, private_note, ros_date, wps_code, urgency, urgency_reason, budget_item',
  vendors: 'name, vendor_type, tax_no, country, city, email, phone, contact_name, payment_terms, approved_until, notes, category_codes',
  hakedis: 'period_start, period_end, retention_pct, advance_deduction, price_escalation, other_deductions, deduction_note, vat_pct, notes',
};
export const hakedisStamp = async (supabase: any, id: string) =>
  `${await formStamp(supabase, 'hakedis', id, STAMP.hakedis)}${await formStamp(supabase, 'hakedis_lines', id, 'id, cum_qty')}`;

export async function assertFresh(f: FormData, current: () => Promise<string>) {
  const seen = f.get('_stamp');
  if (seen && seen !== (await current())) fail(tx('Someone else changed this record while you were editing. Reload the page and enter your change again.'));
}
