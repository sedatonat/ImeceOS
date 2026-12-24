/** The same material at another site (wh_elsewhere, wh_asks; 0150). Pure. */
import { L } from './tx';
import type { Tone } from '@/components/ui';

export type Spot = { project_id: string; warehouse_id: string; here: number; spare: number; moved_on: string | null; price: number | null; cur: string | null };
export type Need = { id: string; mr_id: string; mr: string; item: number; project_id: string; name: string; unit: string; code: string | null; qty: number; whole: number; need_on: string | null; status: string; who: string | null; price: number | null; cur: string | null; at: Spot[] };
export type AskStatus = 'asked' | 'agreed' | 'refused' | 'sent' | 'received' | 'cancelled';
export type Ask = {
  id: string; mr_line_id: string | null; description: string; unit: string; qty: number; from_project_id: string; from_warehouse_id: string; to_project_id: string; needed_on: string | null; note: string | null; status: AskStatus; given_qty: number | null; send_on: string | null; answer: string | null;
  asked_by: string | null; asked_at: string; answered_by: string | null; answered_at: string | null; transfer_id: string | null;
};
export const ASK_STATUS: Record<AskStatus, string> = L({ asked: 'Waiting for an answer', agreed: 'They will send it', refused: 'They cannot give it', sent: 'On its way', received: 'It arrived', cancelled: 'Taken back' });
export const ASK_TONE: Record<AskStatus, Tone> = { asked: 'warn', agreed: 'gold', refused: 'muted', sent: 'info', received: 'ok', cancelled: 'muted' };
export const askOpen = (a: Pick<Ask, 'status'>) => ['asked', 'agreed', 'sent'].includes(a.status);

export const best = (n: Need): Spot => n.at[0];
export const covers = (n: Need) => best(n).spare >= n.qty;
export const canGive = (n: Need, s: Spot) => Math.min(n.qty, s.spare);
/** What would not have to be bought, at the price of the need or of the stock. */
export function saved(n: Need, s: Spot = best(n)): { amount: number; cur: string } | null {
  const [price, cur] = n.price ? [n.price, n.cur] : [s.price, s.cur];
  return price && cur ? { amount: price * canGive(n, s), cur } : null;
}
