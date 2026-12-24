import { dayDiff } from './claims';
import { monthLabel } from './finance';
import { L, tx } from './tx';

export type TaxFreq = 'month' | 'quarter' | 'year';
export type TaxDue = { rule_id: string; code: string | null; name: string; name_en: string | null; freq: TaxFreq; period: string; ends: string; due_on: string; moved: boolean; source: string; pays: boolean; amount: number | null; guess: boolean; filed_on: string | null; paid_on: string | null; cash_account_id: string | null; note: string | null; booked: boolean };
export type TaxRule = { id: string; code: string | null; name: string; name_en: string | null; freq: TaxFreq; after: number; due_month: number | null; day: number; prior: boolean; source: string; pays: boolean; account: string; since: string; active: boolean; sort: number };

export const TAX_FREQ = L({ month: 'Every month', quarter: 'Every quarter', year: 'Once a year' }) as Record<TaxFreq, string>;
export const TAX_SOURCE = L({ manual: 'Written by hand', vat: 'VAT accounts 191 and 391', payroll_tax: 'Payroll: income tax and stamp duty', sgk: 'Payroll: social security and unemployment' }) as Record<string, string>;

export type TaxState = 'done' | 'late' | 'soon' | 'filed' | 'open';
/** Done: paid, or sent when there is nothing to pay. A tax of zero is done once it is sent. */
export function taxState(t: Pick<TaxDue, 'pays' | 'amount' | 'guess' | 'filed_on' | 'paid_on' | 'due_on'>, today: string): { state: TaxState; days: number } {
  const days = dayDiff(today, t.due_on), done = t.pays ? !!t.paid_on || (!!t.filed_on && !t.guess && t.amount === 0) : !!t.filed_on;
  return { state: done ? 'done' : days < 0 ? 'late' : days <= 7 ? 'soon' : t.filed_on ? 'filed' : 'open', days };
}
export function periodName(freq: TaxFreq, period: string): string {
  if (freq === 'month') return monthLabel(period);
  const q = /^(\d{4})-Q(\d)$/.exec(period);
  return q ? tx('quarter {q} of {y}', { q: q[2], y: q[1] }) : period;
}
/** When a rule falls due, in words: "day 28 of the next month". */
export function whenDue(r: Pick<TaxRule, 'freq' | 'after' | 'due_month' | 'day'>, monthName: (m: number) => string): string {
  const day = r.day ? tx('day {n}', { n: r.day }) : tx('last day');
  if (r.freq === 'year') return tx('{d} of {m}', { d: day, m: monthName(r.due_month ?? 1) });
  return r.after === 0 ? tx('{d} of the same month', { d: day }) : r.after === 1 ? tx('{d} of the next month', { d: day }) : tx('{d} of the month, {n} months later', { d: day, n: r.after });
}
