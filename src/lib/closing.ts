/** Approved orders that nobody closes (po_close_list, 0150): what stands in the way of each. Pure. */
import { dayDiff } from './claims';
import { L } from './tx';

export type OpenOrder = {
  id: string; number: string; title: string; project_id: string; vendor_id: string | null; vendor: string | null; cur: string; due: string | null; buyer: string | null; worth: number | null; open_worth: number | null; share: number | null;
  lines: number; /** only services: nothing enters a warehouse, the invoices count */ service: boolean; open_lines: number; unbilled: number; unbilled_worth: number | null; waits: boolean; open_bills: number; last_on: string | null; moving: number; note: string | null; note_on: string | null; next_on: string | null;
};
export type CloseGroup = 'ready' | 'rest' | 'invoice' | 'silent' | 'running';
export const CLOSE_GROUPS: CloseGroup[] = ['ready', 'rest', 'invoice', 'silent'];
export const CLOSE_GROUP: Record<CloseGroup, string> = L({ ready: 'Ready to close', rest: 'Small rest', invoice: 'Waiting for a paper', silent: 'Nothing happens', running: 'Running' });
export const CLOSE_TEXT: Record<CloseGroup, string> = L({
  ready: 'Everything came and everything is invoiced', rest: 'Almost all of it came; will the rest still come?', invoice: 'Everything came, but an invoice or an approval is missing', silent: 'The date has passed long ago and nothing moves', running: 'On its way in the normal course',
});
export const SMALL = 0.1, QUIET = 30, SETTLED = 14;
/** Why the rest will not come; the words stand in the closing note of the order. */
export const CLOSE_REASON: Record<string, string> = L({ vendor: 'The supplier will not deliver the rest', measure: 'Came by weight or measure, nothing is missing', not_needed: 'The rest is not needed', elsewhere: 'The rest was bought elsewhere' });

/** Days since something happened on the order; before the first receipt the delivery date counts. */
export const idleDays = (o: OpenOrder, today: string) => (o.last_on || o.due ? Math.max(dayDiff((o.last_on ?? o.due)!, today), 0) : 0);
export function closeGroup(o: OpenOrder, today: string): CloseGroup {
  if (!o.open_lines) return o.unbilled || o.open_bills || o.waits ? 'invoice' : 'ready';
  if (o.moving || o.waits) return 'running';
  const idle = idleDays(o, today);
  if (o.share !== null && o.share >= 1 - SMALL && idle > SETTLED) return 'rest';
  return o.due && dayDiff(o.due, today) > QUIET && idle > QUIET ? 'silent' : 'running';
}
/** Somebody wrote about it recently, or named a day for the next step. */
export const followed = (o: OpenOrder, today: string) => (!!o.next_on && o.next_on >= today) || (!!o.note_on && dayDiff(o.note_on, today) <= SETTLED);
