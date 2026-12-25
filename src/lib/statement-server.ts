// Reads the bank statements and what stands open on both sides (0166).
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { OpenEntry, OpenInvoice, OpenLine, Rule } from './statement-match';

export type BankAccount = { id: string; name: string; currency: string; first_on: string | null; to_on: string | null; closing: number | null; books: number | null; bank_n: number; bank_in: number; bank_out: number; bank_oldest: string | null; book_n: number; book_in: number; book_out: number; breaks: number };
export type LeftLine = OpenLine & { ref: string | null; note: string | null; noted_on: string | null };
const n = (v: unknown) => Number(v ?? 0);

export const loadBankAccounts = async (s: SupabaseClient): Promise<BankAccount[]> => ((await s.rpc('acc_statement_accounts')).data ?? []).map((a: any) => ({ ...a, closing: a.closing === null ? null : n(a.closing), books: a.books === null ? null : n(a.books), bank_in: n(a.bank_in), bank_out: n(a.bank_out), book_in: n(a.book_in), book_out: n(a.book_out) }));
/** What is left of the difference when every open line of both sides is taken out: it comes from before the first statement. */
export const unexplained = (a: BankAccount) => Math.round((n(a.closing) - n(a.books) - a.bank_in - a.bank_out + a.book_in + a.book_out) * 100) / 100;
export async function loadLeft(s: SupabaseClient, accounts: BankAccount[]): Promise<LeftLine[]> {
  const by = new Map(accounts.map((a) => [a.id, a])), { data } = await fetchAll<any>(() => s.rpc('acc_statement_left'), null);
  return data.filter((r) => by.has(r.cash_account_id)).map((r) => ({ id: r.id, on_day: r.on_day, text: r.text, ref: r.ref, amount: n(r.amount), currency: by.get(r.cash_account_id)!.currency, account: r.cash_account_id, note: r.note, noted_on: r.noted_on })).sort((a, b) => b.on_day.localeCompare(a.on_day) || a.id.localeCompare(b.id));
}
export async function loadBookLines(s: SupabaseClient, accounts: BankAccount[]): Promise<OpenEntry[]> {
  const all = await Promise.all(accounts.filter((a) => a.to_on).map(async (a) => ((await s.rpc('acc_statement_open', { p_account: a.id })).data ?? []).map((r: any) => ({ ...r, amount: n(r.amount), account: a.id }))));
  return (all.flat() as OpenEntry[]).sort((a, b) => a.on_day.localeCompare(b.on_day) || a.id.localeCompare(b.id));
}
/** Sales invoices that still wait for money, oldest first. */
export async function loadOpenInvoices(s: SupabaseClient): Promise<(OpenInvoice & { project_id: string | null; day: string })[]> {
  const { data } = await s.from('acc_sales_invoices').select('id, number, party_id, project_id, currency, receivable, invoice_date, due_date, acc_parties(name), acc_receipts(amount, status)').eq('status', 'issued').order('invoice_date').order('id').limit(1000);
  return (data ?? []).map((i: any) => ({ id: i.id, number: i.number, party_id: i.party_id, party: i.acc_parties?.name ?? '', project_id: i.project_id, currency: i.currency, day: i.invoice_date, due: i.due_date ?? new Date(Date.parse(i.invoice_date) + 30 * 864e5).toISOString().slice(0, 10), open: Math.round((n(i.receivable) - (i.acc_receipts ?? []).filter((r: any) => r.status === 'posted').reduce((a: number, r: any) => a + n(r.amount), 0)) * 100) / 100 })).filter((i) => i.open > 0.005).sort((a, b) => a.due.localeCompare(b.due) || a.number.localeCompare(b.number));
}
export const loadRules = async (s: SupabaseClient): Promise<(Rule & { account: string })[]> => ((await s.from('acc_statement_rules').select('id, words, side, account_id, party_id, says, acc_accounts(code, name)').order('words').order('id')).data ?? []).map((r: any) => ({ ...r, account: r.acc_accounts ? `${r.acc_accounts.code} ${r.acc_accounts.name}` : '' }));
