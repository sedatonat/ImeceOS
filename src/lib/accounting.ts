import type { SupabaseClient } from '@supabase/supabase-js';
import { tx, L, uiLocale } from './tx';
import { todayIst } from './day';

/**
 * Accounting core (0054): helpers and constants.
 * Rules live in the database (debit = credit, period lock, posted entries are immutable, permissions); this is only read convenience.
 */

export type AccPerms = {
  org: string | null; view: boolean; post: boolean; setup: boolean; party: boolean; sales: boolean; receipt: boolean; close: boolean; reopen: boolean;
  payer: boolean;
};

/** The user's accounting permissions in this organisation (read in one request). */
export async function accPerms(supabase: SupabaseClient): Promise<AccPerms> {
  const { data: org } = await supabase.rpc('current_org');
  const keys = ['acc.books.view', 'acc.journal.post', 'acc.setup.manage', 'acc.party.manage', 'acc.sales_invoice.post', 'acc.receipt.post',
    'acc.period.close', 'acc.period.reopen', 'maliyet.invoices.decide'] as const;
  const r = await Promise.all(keys.map((k) => (org ? supabase.rpc('has_perm', { p_org: org, p_key: k }) : Promise.resolve({ data: false }))));
  const [view, post, setup, party, sales, receipt, close, reopen, payer] = r.map((x) => !!x.data);
  return { org: (org as string) ?? null, view, post, setup, party, sales, receipt, close, reopen, payer };
}

export const KIND_TR: Record<string, string> = L({
  asset: 'Asset', liability: 'Liability', equity: 'Equity (account class)', income: 'Income', expense: 'Expense account', cost: 'Cost', memo: 'Memorandum',
});
export const PARTY_MODE_TR: Record<string, string> = L({ none: 'No party account', optional: 'Party optional', required: 'Party required' });
export const PARTY_KIND_TR: Record<string, string> = L({
  customer: 'Customer', supplier: 'Vendor', subcontractor: 'Subcontractor', employee: 'Employee', other: 'Other',
});
export const JOURNAL_KIND_TR: Record<string, string> = L({ manual: 'Manual', auto: 'Automatic', reversal: 'Reversal', opening: 'Year opening', closing: 'Year-end closing' });
export const JOURNAL_STATUS_TR: Record<string, string> = L({ draft: 'Draft', posted: 'Posted' });
export const SALES_STATUS_TR: Record<string, string> = L({ draft: 'Draft', issued: 'Issued', paid: 'Collected', cancelled: 'Canceled' });
export const RECEIPT_KIND_TR: Record<string, string> = L({ invoice: 'Invoice collection', advance: 'Advance', on_account: 'On account (no invoice)' });
export const BUCKETS: [string, string][] = L([['not_due', 'Not yet due'], ['0-30', '0–30 days'], ['31-60', '31–60 days'], ['61-90', '61–90 days'], ['90+', '90+ days']]);

/** Source of an automatic entry → screen address and name. */
export const SOURCE: Record<string, [string, (id: string) => string]> = L({
  invoices: ['Purchase invoice', (id: string) => `/app/cost/invoices/${id}`],
  hakedis: ['Subcontractor progress payment', (id: string) => `/app/cost/progress-payments/${id}`],
  fin_payments: ['Payment', () => '/app/cost/payments'],
  fin_direct_costs: ['Direct cost', (id: string) => `/app/cost/direct?id=${id}`],
  acc_sales_invoices: ['Sales invoice', (id: string) => `/app/accounting/sales/${id}`],
  acc_depreciation_runs: ['Depreciation', () => '/app/accounting/assets'],
  acc_receipts: ['Collection', () => '/app/accounting/collections'],
  acc_statement_lines: ['Bank statement', () => '/app/accounting/statements?tab=done'],
  pr_runs: ['Payroll', (id: string) => `/app/payroll/${id}`],
  pr_payments: ['Salary payment', () => '/app/payroll'],
  acc_tax_items: ['Tax calendar', () => '/app/accounting/taxes'],
  fin_cheque_moves: ['Cheques and notes', () => '/app/cost/cheques'],
  fn_loans: ['Loan', () => '/app/financing/loans'],
  fn_dues: ['Instalment', () => '/app/financing/loans'],
  fn_letter_draws: ['Letter of credit', () => '/app/financing/letters'],
  fin_prime_contracts: ['Client contract', () => '/app/cost/contracts'],
  organizations: ['Opening entry', () => '/app/accounting/entries'],
});

/** Income statement order (classes 6 and 7 of the Turkish Uniform Chart of Accounts). */
export const IS_ORDER = ['60', '61', '62', '63', '64', '65', '66', '67', '68', '69', '71', '72', '73', '74', '75', '76', '77', '78'];

// ── Dates: period filters ───────────────────────────────────────────────────
export const todayIso = () => todayIst();
export const monthStart = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
export const yearStart = (d = new Date()) => `${d.getFullYear()}-01-01`;
export const isoOk = (s?: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
/** ?bas=…&bit=… filter; without it, start of year → today. */
export const range = (sp: { bas?: string; bit?: string }, from = yearStart()) => ({ from: isoOk(sp.bas) ?? from, to: isoOk(sp.bit) ?? todayIso() });

/** Amount: two decimals, in the UI locale. Zero → empty when blankZero. */
export const money = (v?: number | string | null, blankZero = false) => {
  const n = Number(v ?? 0);
  if (blankZero && Math.abs(n) < 0.005) return '';
  return n.toLocaleString(uiLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
/** Debit / credit balance: "1,234.00 Dr" or "1,234.00 Cr". */
export const balanceText = (v: number) => (Math.abs(v) < 0.005 ? money(0) : tx(v > 0 ? '{amount} Dr' : '{amount} Cr', { amount: money(Math.abs(v)) }));

/** Database error for the user: row-level rule → "not allowed", the rest is already a readable message. */
export function dbMessage(e: { message: string; code?: string } | null | undefined, what = tx('this action')) {
  if (!e) return '';
  if (/row-level security|42501|permission denied/.test(e.message + (e.code ?? ''))) return tx('Not allowed: {what}.', { what });
  if (/duplicate key|23505/.test(e.message + (e.code ?? ''))) return tx('This record already exists (same code or number).');
  return e.message.replace(/^error:\s*/i, '');
}
