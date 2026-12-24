import { dayDiff } from './claims';
import { L } from './tx';

export type ChequeStatus = 'portfolio' | 'bank' | 'endorsed' | 'collected' | 'bounced' | 'returned' | 'given' | 'paid' | 'cancelled';
export type Cheque = { id: string; side: 'in' | 'out'; kind: 'cheque' | 'note'; number: string; bank: string | null; drawer: string | null; party_id: string | null; vendor_id: string | null; who: string; project_id: string | null; currency: string; amount: number;
  entered_on: string; due_on: string; show_by: string; status: ChequeStatus; cash_account_id: string | null; account: string | null; endorsed_to: string | null; note: string | null; papers: string[] | null; same_place: boolean };
export type ChequeStep = Exclude<ChequeStatus, 'portfolio' | 'given'>;

export const CHEQUE_KIND = L({ cheque: 'Cheque', note: 'Promissory note' }) as Record<string, string>;
export const CHEQUE_STATUS: Record<ChequeStatus, string> = L({ portfolio: 'In our safe', bank: 'At the bank', endorsed: 'Endorsed', collected: 'Collected', bounced: 'Came back unpaid', returned: 'Given back', given: 'Given', paid: 'Paid', cancelled: 'Cancelled' });
/** What can happen next. The first one is the usual way. */
export const NEXT: Record<ChequeStatus, ChequeStep[]> = { portfolio: ['bank', 'collected', 'endorsed', 'bounced', 'returned'], bank: ['collected', 'bounced', 'returned'], endorsed: ['bounced'], given: ['paid', 'cancelled'], collected: [], bounced: [], returned: [], paid: [], cancelled: [] };
export const isOpen = (c: Pick<Cheque, 'status'>) => NEXT[c.status].length > 0 && c.status !== 'endorsed';

export type ChequeState = 'finished' | 'later' | 'week' | 'show' | 'lost' | 'asked' | 'pay' | 'overdue' | 'passed_on';
/**
 * What the day asks for. A cheque in hand can be shown to the bank from its date until show_by; after that the bank does not have to pay and the right against the others who signed it is gone.
 * Once it is at the bank, only the answer is waited for. Our own cheque must be covered on its date.
 */
export function chequeState(c: Pick<Cheque, 'side' | 'status' | 'due_on' | 'show_by'>, today: string): { state: ChequeState; days: number } {
  const days = dayDiff(today, c.due_on);
  if (c.status === 'endorsed') return { state: dayDiff(today, c.show_by) < 0 ? 'finished' : 'passed_on', days };
  if (!isOpen(c)) return { state: 'finished', days };
  if (c.side === 'out') return { state: days < 0 ? 'overdue' : days <= 7 ? 'pay' : 'later', days };
  if (days > 0) return { state: days <= 7 ? 'week' : 'later', days };
  if (c.status === 'bank') return { state: 'asked', days };
  const left = dayDiff(today, c.show_by);
  return left < 0 ? { state: 'lost', days: left } : { state: 'show', days: left };
}
/** Work first: what is lost or runs out soonest on top. */
const ORDER: ChequeState[] = ['lost', 'overdue', 'show', 'asked', 'pay', 'week', 'later', 'passed_on', 'finished'];
/** The bank answers within a day or two; after this many days somebody should call. */
export const ASK_AFTER = 3;
export const byUrgency = (today: string) => (a: Cheque, b: Cheque) => ORDER.indexOf(chequeState(a, today).state) - ORDER.indexOf(chequeState(b, today).state) || a.due_on.localeCompare(b.due_on) || a.number.localeCompare(b.number);
