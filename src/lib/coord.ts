// Coordination board: the real state of a requisition/order in the procurement pipeline + what is awaited from whom.
// The 13 statuses of the old "Procurement" board were simplified; "Awaiting response" and "On hold" need a reason.
import { L } from './tx';
import { LC } from './tx-labels';

export const CO_ST: [string, string, string][] = LC([
  ['todo', 'To do', 'b'], ['sourcing', 'Sourcing', 'b'], ['rfq', 'Quotation (RFQ)', 'b'], ['waiting', 'Awaiting response', 'a'],
  ['contract', 'Contract', 'b'], ['po', 'Purchase order (PO)', 'b'], ['approval', 'Under approval', 'a'], ['payment', 'Payment / advance', 'a'],
  ['delivery', 'Delivery and documents', 'b'], ['hold', 'On hold', 'r'], ['done', 'Fully complete', 'ok'],
]);
export const coLabel = (k?: string | null) => CO_ST.find((s) => s[0] === k)?.[1] ?? k ?? '—';
export const WAIT_ON = L(['Employer', 'Design office', 'Site team (requester)', 'Vendor', 'Contracts department', 'Accounting / finance', 'Head office (HQ)', 'Quality', 'Logistics / customs', 'Warehouse']);
export const PRIO: [string, string][] = LC([['highest', 'Highest'], ['high', 'High'], ['normal', 'Normal'], ['low', 'Low']]);
/** Current due date of the card: revised if any, otherwise initial */
export const dueOf = (c: any) => c.revised_due ?? c.initial_due ?? null;
/** Stale: days since the last update */
export const staleDays = (c: any) => Math.floor((Date.now() - Date.parse(c.last_update_at)) / 864e5);
