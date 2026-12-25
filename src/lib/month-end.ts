// Month end (0134): the checks of acc_month_end, in the order they are worked through, and where each one is solved.
import { tx } from './tx';

export type Check = { key: string; label: string; why: string; href: string; n: number };
/** Stops a clean close (red) or is worth a look (amber). Nothing is blocked. */
export const HARD = ['drafts', 'no_entry', 'invoices', 'hakedis', 'sales_drafts', 'depreciation', 'earlier_open'];

export function checks(r: Record<string, number>, end?: string): Check[] {
  const list: Omit<Check, 'n'>[] = [
    { key: 'earlier_open', label: tx('Earlier months are still open'), why: tx('Close the months in order, so an old date cannot slip in.'), href: '/app/accounting/periods' },
    { key: 'invoices', label: tx('Purchase invoices not approved'), why: tx('An invoice reaches the books when it is approved.'), href: '/app/cost/invoices' },
    { key: 'hakedis', label: tx('Subcontractor progress payments not approved'), why: tx('The cost of the month is missing until they are approved.'), href: '/app/cost/progress-payments' },
    { key: 'billings', label: tx('Client progress payments not certified'), why: tx('The revenue of the month depends on them.'), href: '/app/cost/client-payments' },
    { key: 'sales_drafts', label: tx('Sales invoices left as draft'), why: tx('A draft is not in the books and has no VAT.'), href: '/app/accounting/sales' },
    { key: 'receipts', label: tx('Warehouse documents not approved'), why: tx('Goods that arrived but are not in stock.'), href: '/app/warehouse' },
    { key: 'expenses', label: tx('Expenses waiting for a decision'), why: tx('Spent this month, not decided yet.'), href: '/app/cost/expenses' },
    { key: 'drafts', label: tx('Journal entries left as draft'), why: tx('Post them or delete them; after closing neither is possible.'), href: '/app/accounting/entries' },
    { key: 'no_entry', label: tx('Approved documents without a journal entry'), why: tx('Use "Write missing entries" on the chart of accounts page.'), href: '/app/accounting/chart-of-accounts' },
    { key: 'no_bank', label: tx('Payments without a bank or cash account'), why: tx('They were booked to the default bank account.'), href: '/app/cost/payments' },
    { key: 'statements', label: tx('Bank accounts without a statement until the end of the month'), why: tx('Load the statement, so that the bank balance is proven.'), href: '/app/accounting/statements' },
    { key: 'bank_lines', label: tx('Lines of the bank that are not in our books'), why: tx('Charges, interest or a collection nobody has entered.'), href: '/app/accounting/statements?tab=bank' },
    { key: 'no_rate', label: tx('Currencies without a rate in the last week of the month'), why: tx('An older rate is used instead.'), href: '/app/misc/rates' },
    { key: 'minus_cash', label: tx('Cash accounts below zero'), why: tx('Cash cannot be negative: a receipt or a transfer is missing.'), href: '/app/accounting/bank' },
    { key: 'severance', label: tx('Projects whose severance is not in the books'), why: tx('What the people earned and the provision account 472 lie more than one percent apart.'), href: `/app/payroll/severance${end ? `?d=${end}` : ''}` },
    { key: 'depreciation', label: tx('Assets waiting for depreciation'), why: tx('Book the depreciation of the month.'), href: '/app/accounting/assets' },
  ];
  return list.map((c) => ({ ...c, n: Number(r[c.key] ?? 0) }));
}
/** The month people close now: the earliest open one that has ended, otherwise the current one. */
export function pickPeriod<T extends { id: string; start_date: string; end_date: string; status: string }>(periods: T[], today: string, id?: string): T | undefined {
  const s = [...periods].sort((a, b) => a.start_date.localeCompare(b.start_date));
  return s.find((p) => p.id === id) ?? s.filter((p) => p.end_date < today).pop() ?? s.find((p) => p.start_date <= today && p.end_date >= today) ?? s[0];
}
