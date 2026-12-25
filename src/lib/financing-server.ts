import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { Bank, Draw, DueRow, Fx, Letter, Limit, Loan, Need, Use } from './financing';

const all = async <T>(q: () => any, key = 'id'): Promise<T[]> => { const { data, error } = await fetchAll<T>(q, key); if (error) throw new Error(error.message); return data; };
const nums = <T extends Record<string, any>>(r: T, ...keys: (keyof T)[]): T => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, r[k] === null || r[k] === undefined ? null : Number(r[k])])) });

export async function loadBanks(s: SupabaseClient) {
  const list = (await all<Bank>(() => s.from('fn_banks').select('id, name, kind, contact, phone, note, is_active'))).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return { list, live: list.filter((b) => b.is_active), of: (id?: string | null) => list.find((b) => b.id === id) ?? null };
}
export type Banks = Awaited<ReturnType<typeof loadBanks>>;
export const loadLimits = async (s: SupabaseClient) => (await all<Limit>(() => s.from('fn_limits').select('id, bank_id, kind, currency, amount, valid_until, note'))).map((r) => nums(r, 'amount'));
/** How much of the limits is used, by bank, kind and currency. */
export async function loadUse(s: SupabaseClient): Promise<Use[]> {
  const { data, error } = await s.rpc('fn_use');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Use[]).map((r) => nums(r, 'amount', 'items'));
}
export type Back = { bond_id: string; number: string | null; type: string; bank: string | null; project_id: string | null; currency: string; amount: number; free: number; why: 'expired' | 'closing' | 'recovered'; expiry_date: string | null; commission_pct: number | null };
/** Guarantee letters that could come back or be lowered. */
export async function loadBack(s: SupabaseClient): Promise<Back[]> {
  const { data, error } = await s.rpc('fn_back');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Back[]).map((r) => nums(r, 'amount', 'free', 'commission_pct'));
}
export const loadLoans = async (s: SupabaseClient) => (await all<Loan>(() => s.from('fn_loans').select('id, bank_id, need_id, kind, title, number, project_id, currency, amount, rate, rate_per, floating, plan, every, months, grace, tax_pct, fee, start_on, money_on, cash_account_id, account, status, closed_on, collateral, note, journal_id')))
  .map((r) => nums(r, 'amount', 'rate', 'every', 'months', 'grace', 'tax_pct', 'fee')).sort((a, b) => b.start_on.localeCompare(a.start_on) || a.title.localeCompare(b.title, 'tr'));
export async function loadDues(s: SupabaseClient, loan?: string): Promise<Map<string, DueRow[]>> {
  const rows = await all<DueRow>(() => { const q = s.from('fn_dues').select('id, loan_id, no, due_on, principal, interest, tax, fee, paid_on, cash_account_id, invoice_id, journal_id'); return loan ? q.eq('loan_id', loan) : q; }), by = new Map<string, DueRow[]>();
  for (const r of rows.map((x) => nums(x, 'principal', 'interest', 'tax', 'fee')).sort((a, b) => a.no - b.no)) by.set(r.loan_id, [...(by.get(r.loan_id) ?? []), r]);
  return by;
}
export const loadNeeds = async (s: SupabaseClient) => (await all<Need>(() => s.from('fn_needs').select('id, title, project_id, currency, amount, needed_on, note, closed_on, decided_by'))).map((r) => nums(r, 'amount')).sort((a, b) => (a.closed_on ?? '9').localeCompare(b.closed_on ?? '9') * -1 || (a.needed_on ?? '9').localeCompare(b.needed_on ?? '9'));
export const loadLetters = async (s: SupabaseClient) => (await all<Letter>(() => s.from('fn_letters').select('id, bank_id, number, po_id, vendor_id, project_id, goods, currency, amount, over_pct, opened_on, ship_by, valid_until, present_days, pay_days, papers, status, note'))).map((r) => nums(r, 'amount', 'over_pct', 'present_days', 'pay_days'));
export const loadDraws = async (s: SupabaseClient) => (await all<Draw>(() => s.from('fn_letter_draws').select('id, letter_id, docs_on, amount, pay_on, invoice_id, remark, paid_on, cash_account_id, payment_id'))).map((r) => nums(r, 'amount')).sort((a, b) => a.docs_on.localeCompare(b.docs_on));
/** Today's rates. A currency without a rate cannot be compared: null. */
export async function loadFx(s: SupabaseClient): Promise<Fx> {
  const { data } = await s.from('v_fx_now').select('currency, rate_try'), rate = new Map<string, number>([['TRY', 1], ...((data ?? []) as { currency: string; rate_try: number }[]).map((r) => [r.currency, Number(r.rate_try)] as [string, number])]);
  return (amount, from, to) => { const a = rate.get(from), b = rate.get(to); return from === to ? amount : a && b ? (amount * a) / b : null; };
}
export type Till = { id: string; name: string; currency: string };
/** The accounts money can come into and go out of; empty for those who may not enter payments. */
export const loadFnTills = async (s: SupabaseClient) => { const { data } = await s.rpc('fn_tills'); return (data ?? []) as Till[]; };
