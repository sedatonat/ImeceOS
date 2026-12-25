import { dayDiff } from './claims';
import { fmtDay, fmtMoney } from './format';
import { tx } from './tx';

export type InOrder = { id: string; number: string; title: string | null; project: string | null; named: boolean; received: number; invoiced: number };
export type Incoming = { id: string; number: string | null; scenario: 'TEMEL' | 'TICARI'; sender_vkn: string; sender_name: string; issue_date: string; received_on: string; object_by: string; currency: string; payable: number | null; net: number | null; vat: number | null; order_ref: string | null; status: 'received' | 'accepted' | 'rejected'; answer_note: string | null; by_letter: boolean; answered_on: string | null; invoice_id: string | null;
  vendor_id: string | null; vendor: string | null; po_id: string | null; twin: string | null; twin_no: string | null; orders: InOrder[]; open: boolean; has_xml: boolean };

export type InState = 'waiting' | 'late' | 'recorded' | 'objected';
/** Late: the days to object are over, so it counts as accepted; it still has to be recorded. */
export function inState(i: Pick<Incoming, 'invoice_id' | 'status' | 'object_by'>, today: string): { state: InState; days: number } {
  const days = dayDiff(today, i.object_by);
  return { state: i.invoice_id ? 'recorded' : i.status === 'rejected' ? 'objected' : days < 0 || i.status === 'accepted' ? 'late' : 'waiting', days };
}
/** Without the net amount in the file, 20 % VAT is assumed for the comparison only. */
export const netOf = (i: Pick<Incoming, 'net' | 'payable'>) => i.net ?? Math.round(((i.payable ?? 0) / 1.2) * 100) / 100;
export type Verdict = 'match' | 'over' | 'under' | 'nothing';
/** The invoice against what came to site for this order and was not invoiced yet. Half a percent of difference is rounding. */
export function against(net: number, o: Pick<InOrder, 'received' | 'invoiced'>): { room: number; diff: number; verdict: Verdict } {
  const room = Math.max(o.received - o.invoiced, 0), diff = Math.round((net - room) * 100) / 100, slack = Math.max(1, room * 0.005);
  return { room, diff, verdict: room < 1 ? 'nothing' : diff > slack ? 'over' : diff < -slack ? 'under' : 'match' };
}
export type Finding = { code: 'twin' | 'unknown' | 'no_order' | 'over' | 'under' | 'match'; diff: number; order: InOrder | null };
/** The one thing to look at first. The order the supplier names comes before the one that fits best. */
export function finding(i: Incoming): Finding {
  if (i.twin) return { code: 'twin', diff: 0, order: null };
  if (!i.vendor_id) return { code: 'unknown', diff: 0, order: null };
  const order = i.orders[0] ?? null, a = order && against(netOf(i), order);
  if (!order || !a) return { code: 'no_order', diff: 0, order: null };
  return { code: a.verdict === 'nothing' ? 'over' : a.verdict, diff: a.diff, order };
}
/** The objection in words. A basic e-invoice cannot be refused in the system, so it needs a letter that can be proved. */
export const objectionText = (i: Incoming, reason: string, days: number) => [
  tx('To {firm}', { firm: i.vendor ?? i.sender_name }), '',
  tx('Your invoice {no} of {d}, received on {r}, asks for {a}.', { no: i.number ?? '', d: fmtDay(i.issue_date), r: fmtDay(i.received_on), a: `${fmtMoney(i.payable)} ${i.currency}` }),
  tx('We object to its content within the legal period of {n} days (Turkish Commercial Code, article 21/2) for the following reason:', { n: days }), '',
  reason.trim(), '',
  tx('Please cancel the invoice or send a return invoice, and issue a correct one. It has not been entered in our books.'),
].join('\n');
