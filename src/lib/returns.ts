// Goods that went back to a supplier (0167): did the money come, did the goods come again. Plain functions, no database.
import { dayDiff } from './claims';
import { fmtDay, fmtMoney, fmtNum } from './format';
import { L, tx } from './tx';

export type Ret = {
  doc_id: string; number: string; on_day: string; project_id: string | null; vendor_id: string | null; vendor: string | null; po_id: string | null; po: string | null; po_open: boolean; currency: string | null; item: string; items: number; qty: number; unit: string | null; why: string | null;
  worth: number | null; owes: boolean; owed: number | null; missing: number; missing_value: number | null; bill_id: string | null; bill_no: string | null; bill_status: string | null; payable: number | null;
  value: number | null; credit_by: string | null; again: 'yes' | 'no' | null; again_by: string | null; asked_on: string | null; asked: number; note: string | null; credit_id: string | null; credit_no: string | null; credit_on: string | null; credit: number | null; credit_status: string | null; credit_left: number | null;
  claim_id: string | null; claim_status: string | null; short_why: string | null; closed_on: string | null; closed_how: 'payment' | 'refund' | null; came_on: string | null; by_id: string | null;
};
export type RetState = 'money' | 'paper' | 'use' | 'goods' | 'decide' | 'done';
export const RET_STATE = L({ money: 'Credit note missing', paper: 'Credit note to approve', use: 'Credit note not used', goods: 'Goods to come again', decide: 'Nobody decided', done: 'Settled' }) as Record<RetState, string>;
export const RET_TONE: Record<RetState, 'danger' | 'warn' | 'gold' | 'info' | 'muted' | 'ok'> = { money: 'danger', paper: 'warn', use: 'gold', goods: 'info', decide: 'warn', done: 'ok' };

/** First the money that stands on their invoice, then the goods our order still waits for. */
export function returnState(r: Ret): RetState {
  if (r.owes && !r.credit_id) return 'money';
  if (r.credit_id && !r.closed_on && r.credit_status !== 'paid') return r.credit_status === 'approved' ? 'use' : 'paper';
  if (r.po_open && r.missing > 0) return r.again === 'yes' ? 'goods' : 'decide';
  return 'done';
}
/** Days past the agreed day; without one, days beyond the week in which somebody should have asked. */
export function returnLate(r: Ret, today: string): number {
  const s = returnState(r), day = s === 'money' ? r.credit_by : s === 'goods' ? r.again_by : null;
  if (s === 'done' || s === 'paper' || s === 'use') return 0;
  return Math.max(0, day ? dayDiff(day, today) : dayDiff(r.on_day, today) - 7);
}
export function returnText(r: Ret, today: string): string {
  const s = returnState(r), n = returnLate(r, today);
  if (s === 'money') return r.credit_by ? (n ? tx('was due on {d}, {n} days late', { d: fmtDay(r.credit_by), n }) : tx('due by {d}', { d: fmtDay(r.credit_by) })) : tx('no day agreed yet');
  if (s === 'paper') return tx('credit note {no} waits for approval', { no: r.credit_no ?? '' });
  if (s === 'use') return tx('take it off the next payment');
  if (s === 'goods') return r.again_by ? (n ? tx('was due on {d}, {n} days late', { d: fmtDay(r.again_by), n }) : tx('expected on {d}', { d: fmtDay(r.again_by) })) : tx('no day agreed yet');
  if (s === 'decide') return r.again === 'no' ? tx('not wanted again, the order still waits for them') : tx('do we want them again?');
  if (r.closed_how === 'payment') return tx('taken off a payment on {d}', { d: fmtDay(r.closed_on) });
  if (r.closed_how === 'refund') return tx('paid back on {d}', { d: fmtDay(r.closed_on) });
  if (r.credit_id) return tx('credit note {no}', { no: r.credit_no ?? '' });
  return r.came_on ? tx('came again on {d}', { d: fmtDay(r.came_on) }) : tx('never invoiced, order closed without them');
}

export type RetLine = { item: string; qty: number; unit: string | null; price: number | null; over: number; missing: number };
/** The text for the supplier, in his language, not in that of the page. */
export function returnLetter(r: Ret, lines: RetLine[], firm: string, by: string, lang: 'tr' | 'en'): string {
  const tr = lang === 'tr', q = (n: number) => fmtNum(n, n % 1 ? 2 : 0), owes = lines.filter((l) => l.over > 0), miss = r.again === 'yes' && r.po_open ? lines.filter((l) => l.missing > 0) : [];
  const money = r.owed ? `${fmtMoney(r.owed)} ${r.currency ?? ''}`.trim() : null;
  const out = tr
    ? ['Merhaba,', '', `${fmtDay(r.on_day)} tarihinde ${r.number} numaralı fişle size geri gönderdiğimiz malzeme:`, ...lines.map((l) => `- ${l.item}: ${q(l.qty)} ${l.unit ?? ''}`.trim()), ...(r.po ? [`Sipariş: ${r.po}`] : []),
      ...(owes.length ? ['', `Bu malzeme ${r.bill_no ? `${r.bill_no} numaralı faturanızda` : 'faturanızda'} duruyor${money ? `; KDV dahil tutarı ${money}` : ''}. ${fmtDay(by)} gününe kadar alacak dekontunuzu bekliyoruz. İade faturasını bizim kesmemizi istiyorsanız haber vermeniz yeterli.`] : []),
      ...(miss.length ? ['', `Yerine gelecek malzemeyi ${r.again_by ? `${fmtDay(r.again_by)} gününe kadar` : 'en kısa sürede'} bekliyoruz: ${miss.map((l) => `${q(l.missing)} ${l.unit ?? ''} ${l.item}`.trim()).join(', ')}.`] : []), '', 'Saygılarımızla,', firm]
    : ['Hello,', '', `The material we sent back to you on ${fmtDay(r.on_day)} with slip ${r.number}:`, ...lines.map((l) => `- ${l.item}: ${q(l.qty)} ${l.unit ?? ''}`.trim()), ...(r.po ? [`Order: ${r.po}`] : []),
      ...(owes.length ? ['', `It still stands on ${r.bill_no ? `your invoice ${r.bill_no}` : 'your invoice'}${money ? `; with VAT that is ${money}` : ''}. We expect your credit note by ${fmtDay(by)}.`] : []),
      ...(miss.length ? ['', `We expect the replacement ${r.again_by ? `by ${fmtDay(r.again_by)}` : 'as soon as possible'}: ${miss.map((l) => `${q(l.missing)} ${l.unit ?? ''} ${l.item}`.trim()).join(', ')}.`] : []), '', 'Kind regards,', firm];
  return out.join('\n');
}
