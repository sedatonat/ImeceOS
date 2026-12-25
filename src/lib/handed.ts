// Material our store gives to subcontractors against what their finished work needs (0167). Plain functions, no database.
import { dayDiff } from './claims';
import { fmtDay, fmtNum, pctText } from './format';
import { L, tx } from './tx';

export type Handed = {
  id: string; project_id: string; po_id: string; po: string; vendor_id: string; vendor: string; name: string; items: string[]; unit: string; work: string; work_unit: string; per_unit: number; waste_pct: number; price: number | null; currency: string | null; note: string | null; closed_on: string | null;
  given: number; back: number; last_slip: string | null; paid_price: number | null; paid_currency: string | null;
  count_id: string | null; count_on: string | null; work_qty: number; left_qty: number; scrap_qty: number; need_qty: number; gap_qty: number; count_given: number; count_back: number; decided: 'accepted' | 'charged' | null; why: string | null; claim_id: string | null; since: number; counts: number;
};
export type HandedState = 'missing' | 'never' | 'due' | 'ok' | 'closed';
export const HANDED_STATE = L({ missing: 'Material is missing', never: 'Never counted', due: 'Count is due', ok: 'Nothing missing', closed: 'Closed' }) as Record<HandedState, string>;
export const HANDED_TONE: Record<HandedState, 'danger' | 'warn' | 'gold' | 'ok' | 'muted'> = { missing: 'danger', never: 'warn', due: 'gold', ok: 'ok', closed: 'muted' };
/** Counted together at least this often while material goes out. */
export const COUNT_DAYS = 35;

export function handedState(h: Handed, today: string): HandedState {
  if (h.closed_on) return 'closed';
  if (!h.count_id) return h.given > 0 && h.last_slip ? 'never' : 'ok';
  if (h.gap_qty > 0 && !h.decided) return 'missing';
  return h.since !== 0 && dayDiff(h.count_on!, today) > COUNT_DAYS ? 'due' : 'ok';
}
const q = (n: number) => fmtNum(n, n % 1 ? 2 : 0);
export function handedText(h: Handed, today: string): string {
  const s = handedState(h, today);
  if (s === 'closed') return tx('closed on {d}', { d: fmtDay(h.closed_on) });
  if (s === 'never') return tx('{q} went out, nobody has counted', { q: `${q(h.given - h.back)} ${h.unit}` });
  if (s === 'missing') return tx('{q} missing at the count of {d}', { q: `${q(h.gap_qty)} ${h.unit}`, d: fmtDay(h.count_on) });
  if (s === 'due') return tx('last count {n} days ago, {q} went out since', { n: dayDiff(h.count_on!, today), q: `${q(h.since)} ${h.unit}` });
  if (h.decided === 'charged') return tx('{q} charged at the count of {d}', { q: `${q(h.gap_qty)} ${h.unit}`, d: fmtDay(h.count_on) });
  if (h.decided === 'accepted') return tx('{q} accepted at the count of {d}', { q: `${q(h.gap_qty)} ${h.unit}`, d: fmtDay(h.count_on) });
  return h.count_on ? tx('counted on {d}', { d: fmtDay(h.count_on) }) : tx('nothing went out yet');
}
/** What one missing unit costs: the price of the account, or what we paid for it on average. */
export const unitPrice = (h: Handed) => (h.price ?? h.paid_price) ?? null;
/** The account of one count, line by line: what went out has to be somewhere. */
export function handedLines(c: { given_qty: number; back_qty: number; left_qty: number; scrap_qty: number; need_qty: number; work_qty: number }, h: Pick<Handed, 'work' | 'work_unit' | 'per_unit' | 'waste_pct'>): { text: string; qty: number; minus: boolean }[] {
  return [
    { text: tx('Our store gave him'), qty: c.given_qty, minus: false }, { text: tx('He brought back'), qty: c.back_qty, minus: true }, { text: tx('Still lies at his place'), qty: c.left_qty, minus: true }, { text: tx('Scrap, weighed or counted'), qty: c.scrap_qty, minus: true },
    { text: h.waste_pct ? tx('{n} {u} of finished work need, with {p} waste', { n: q(c.work_qty), u: h.work_unit, p: pctText(fmtNum(h.waste_pct, h.waste_pct % 1 ? 1 : 0)) }) : tx('{n} {u} of finished work need', { n: q(c.work_qty), u: h.work_unit }), qty: c.need_qty, minus: true }];
}
