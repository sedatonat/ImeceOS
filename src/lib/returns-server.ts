// Reads the goods that went back to suppliers (0167).
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import { returnLate, type Ret, type RetLine } from './returns';

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
export async function loadReturns(s: SupabaseClient, doc?: string): Promise<Ret[]> {
  const { data } = await fetchAll<any>(() => s.rpc('po_return_list', doc ? { p_doc: doc } : {}), 'doc_id');
  return (data ?? []).map((r) => ({ ...r, qty: Number(r.qty), missing: Number(r.missing), asked: Number(r.asked), worth: n(r.worth), owed: n(r.owed), missing_value: n(r.missing_value), payable: n(r.payable), value: n(r.value), credit: n(r.credit), credit_left: n(r.credit_left) }) as Ret).sort((a, b) => b.on_day.localeCompare(a.on_day) || b.number.localeCompare(a.number));
}
/** What is late, the longest first. */
export const lateReturns = (list: Ret[], today: string) => list.map((r) => ({ r, days: returnLate(r, today) })).filter((x) => x.days > 0).sort((a, b) => b.days - a.days);
export async function loadReturnItems(s: SupabaseClient, doc: string): Promise<RetLine[]> {
  const { data } = await s.rpc('po_return_items', { p_doc: doc });
  return ((data ?? []) as any[]).map((l) => ({ item: l.item, unit: l.unit, qty: Number(l.qty), price: n(l.price), over: Number(l.over), missing: Number(l.missing) }));
}
