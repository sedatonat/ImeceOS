import type { SupabaseClient } from '@supabase/supabase-js';
import type { Moved, Shot } from './cash-check';
import type { Base, Item } from './cash-weeks';
import type { Cheque, ChequeStatus } from './cheques';
import { fetchAll } from './fetch-all';
import type { Incoming } from './incoming';
import type { TaxDue } from './taxes';

const nums = (r: any, ...k: string[]) => { for (const x of k) if (r[x] !== null && r[x] !== undefined) r[x] = Number(r[x]); return r; };

export const loadCashItems = async (s: SupabaseClient, to: string): Promise<Item[]> => {
  const { data, error } = await fetchAll(() => s.rpc('fin_cash_items', { p_to: to }), 'item');
  if (error) throw error;
  return data.map((r) => nums(r, 'amount'));
};
export async function loadCashBase(s: SupabaseClient): Promise<Base | null> {
  const { data } = await s.rpc('fin_cash_base');
  return (data as Base | null) ?? null;
}
export type CashLine = { id: string; name: string; project_id: string | null; currency: string; amount: number; first_on: string; every: 'once' | 'week' | 'month' | 'quarter'; until: string | null; sure: 'known' | 'likely' | 'estimate' };
export const loadCashLines = async (s: SupabaseClient): Promise<CashLine[]> =>
  ((await s.from('fin_cash_lines').select('id, name, project_id, currency, amount, first_on, every, until, sure').order('first_on').limit(500)).data ?? []).map((r: any) => nums(r, 'amount'));

/** The forecasts that were put aside each Monday, and what the accounts did since then. */
export async function loadCashCheck(s: SupabaseClient, from: string): Promise<{ shots: Shot[]; moved: Moved[] }> {
  const [shots, moved] = await Promise.all([s.from('fin_cash_shots').select('taken_on, currency, weeks').gte('taken_on', from).order('taken_on').order('currency').limit(500), s.rpc('fin_cash_happened', { p_from: from })]);
  return { shots: (shots.data ?? []) as Shot[], moved: ((moved.data ?? []) as any[]).map((r) => nums(r, 'amount')) };
}

export type Till = { id: string; name: string; kind: string; currency: string; is_default: boolean };
/** Bank accounts and cash boxes: where money really is. Cheque accounts are left out. */
export const loadTills = async (s: SupabaseClient): Promise<Till[]> =>
  ((await s.from('acc_cash_accounts').select('id, name, kind, currency, is_default').eq('is_active', true).in('kind', ['bank', 'cash']).order('is_default', { ascending: false }).order('name')).data ?? []) as Till[];
export const tillFor = (list: Till[], currency: string) => list.find((t) => t.currency === currency && t.kind === 'bank') ?? list.find((t) => t.currency === currency);

export async function loadCheques(s: SupabaseClient): Promise<Cheque[]> {
  const { data, error } = await fetchAll(() => s.rpc('fin_cheque_list'));
  if (error) throw error;
  return data.map((r) => nums(r, 'amount'));
}
/** An unpaid paper: a sales invoice of a customer, or an invoice / progress payment of a supplier. */
export type Paper = { kind: 'sale' | 'invoice' | 'hakedis'; id: string; who: string; ref: string; currency: string; open: number; due_on: string | null };
export async function loadOwed(s: SupabaseClient): Promise<{ sales: Paper[]; bills: Paper[] }> {
  const [sales, bills] = await Promise.all([
    fetchAll(() => s.from('v_acc_aging').select('doc_id, ref, party_id, open_amount, currency, due_date').eq('side', 'receivable').gt('open_amount', 0), 'doc_id'),
    fetchAll(() => s.from('v_payables').select('id, kind, ref, vendor_id, open_amount, currency, due_date').gt('open_amount', 0)),
  ]);
  const old = (a: Paper, b: Paper) => (a.due_on ?? '9').localeCompare(b.due_on ?? '9') || a.ref.localeCompare(b.ref);
  return {
    sales: sales.data.map((r): Paper => ({ kind: 'sale', id: r.doc_id, who: r.party_id, ref: r.ref ?? '', currency: r.currency, open: Number(r.open_amount), due_on: r.due_date })).sort(old),
    bills: bills.data.map((r): Paper => ({ kind: r.kind === 'invoice' ? 'invoice' : 'hakedis', id: r.id, who: r.vendor_id, ref: r.ref ?? '', currency: r.currency, open: Number(r.open_amount), due_on: r.due_date })).sort(old),
  };
}
export type ChequeMove = { id: string; on_date: string; from_status: ChequeStatus | null; to_status: ChequeStatus; note: string | null; undone_at: string | null; created_by: string | null };
export const loadChequeMoves = async (s: SupabaseClient, id: string): Promise<ChequeMove[]> =>
  ((await s.from('fin_cheque_moves').select('id, on_date, from_status, to_status, note, undone_at, created_by').eq('cheque_id', id).order('created_at')).data ?? []) as ChequeMove[];

export async function loadTaxes(s: SupabaseClient, from: string, to: string): Promise<TaxDue[]> {
  const { data, error } = await s.rpc('acc_tax_due', { p_from: from, p_to: to });
  if (error) throw error;
  return ((data ?? []) as any[]).map((r) => nums(r, 'amount'));
}

export async function loadIncoming(s: SupabaseClient): Promise<Incoming[]> {
  const { data, error } = await fetchAll(() => s.rpc('edoc_desk'));
  if (error) throw error;
  return data.map((r) => ({ ...nums(r, 'payable', 'net', 'vat'), orders: ((r.orders ?? []) as any[]).map((o) => nums(o, 'received', 'invoiced')) }));
}
