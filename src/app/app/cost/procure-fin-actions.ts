'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { moneyIn, num, str } from '@/lib/form';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

/** 3-way-match tolerance (0073). Only organisation admins can write (RLS). Empty field = limit not used. */
export async function saveMatchTolerance(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const scope = str(f, 'category') ? 'category' : 'company';
  const row = { scope, category: str(f, 'category'), price_pct: num(f, 'price_pct'), price_abs: num(f, 'price_abs'), qty_pct: num(f, 'qty_pct'), qty_abs: num(f, 'qty_abs'), updated_at: new Date().toISOString() };
  const { data, error } = id ? await supabase.from('match_tolerance').update(row).eq('id', id).select('id') : await supabase.from('match_tolerance').insert(row).select('id');
  if (error) fail(error.code === '42501' || /row-level security/.test(error.message) ? tx('Only an organisation admin can change match tolerances.') : error.code === '23505' ? tx('A tolerance for this category already exists.') : error.message);
  if (!data?.length) fail(tx('Only an organisation admin can change match tolerances.'));
  revalidatePath('/app/cost/settings');
}
export async function deleteMatchTolerance(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('match_tolerance').delete().eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  revalidatePath('/app/cost/settings');
}

/** Bonds & guarantees register (0074). Write right: maliyet.bonds.manage (RLS). */
export async function saveBond(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id');
  const status = str(f, 'status') ?? 'active';
  const row = {
    bond_type: str(f, 'bond_type'), direction: str(f, 'direction') ?? 'received', project_id: str(f, 'project_id'), po_id: str(f, 'po_id'), contract_id: str(f, 'contract_id'), vendor_id: str(f, 'vendor_id'),
    bond_no: str(f, 'bond_no'), issuer_bank: str(f, 'issuer_bank'), amount: moneyIn(f, 'amount'), currency: str(f, 'currency') ?? 'TRY',
    issue_date: str(f, 'issue_date'), expiry_date: str(f, 'expiry_date'), status, released_at: str(f, 'released_at') ?? (status === 'released' ? todayIst() : null), owner: str(f, 'owner'), notes: str(f, 'notes'), commission_pct: num(f, 'commission_pct'), commission_every: num(f, 'commission_every') ?? 3,
  };
  if (!row.bond_type || !row.amount) fail(tx('Type and amount are required.'));
  if ((row.commission_pct ?? 0) < 0 || (row.commission_pct ?? 0) > 20) fail(tx('The commission is a percentage of the amount for one year, e.g. 1.8.'));
  if (!row.owner) delete (row as any).owner;
  const { data, error } = id ? await supabase.from('fin_bonds').update(row).eq('id', id).select('id') : await supabase.from('fin_bonds').insert(row).select('id');
  if (error) fail(/row-level security/.test(error.message) ? tx('You do not have the right to manage bonds and guarantees.') : error.message);
  if (!data?.length) fail(tx('You do not have the right to manage bonds and guarantees.'));
  revalidatePath('/app/cost/bonds');
}
