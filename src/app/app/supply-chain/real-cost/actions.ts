'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

/** A freight, customs or other invoice for the chosen orders; the database shares it out in the same step. */
export async function saveCost(f: FormData) {
  const { supabase, user } = await requireActive(), orders = f.getAll('order').map(String).filter(Boolean), amount = moneyIn(f, 'amount');
  if (!orders.length) fail(tx('Choose the orders this invoice belongs to.'));
  if (!amount || amount < 0) fail(tx('Enter an amount'));
  const p = { kind: str(f, 'kind'), company: str(f, 'company'), number: str(f, 'number'), on: str(f, 'on'), amount, currency: str(f, 'currency'), basis: str(f, 'basis'), note: str(f, 'note'), charge_back: bool(f, 'charge_back'), orders };
  const { data, error } = await supabase.rpc('lg_cost_save', { p });
  if (error) fail(error);
  await audit(supabase, user, 'logistics_cost', String(data), { number: p.number, amount, orders: orders.length });
  for (const x of ['/app/supply-chain/real-cost', '/app/shipments/invoices']) revalidatePath(x);
  ok(orders.length > 1 ? tx('Saved and shared out over {n} orders.', { n: orders.length }) : tx('Saved on the order.'), orders.length > 1 ? '/app/supply-chain/real-cost' : `/app/supply-chain/real-cost?id=${orders[0]}`);
}
/** Takes a wrongly entered invoice back, with all its shares. */
export async function removeCost(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, back = str(f, 'back') ?? '/app/supply-chain/real-cost';
  const { data, error } = await supabase.from('logistics_costs').delete().eq('id', id).select('invoice_no').maybeSingle();
  if (error) fail(error);
  if (!data) fail(tx('You do not have permission for this action.'));
  await audit(supabase, user, 'logistics_cost_removed', id, { number: data!.invoice_no });
  revalidatePath('/app/supply-chain/real-cost');
  ok(tx('The invoice is taken back from every order.'), back);
}
