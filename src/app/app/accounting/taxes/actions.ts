'use server';
import { revalidatePath } from 'next/cache';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { tx } from '@/lib/tx';

const HOME = '/app/accounting/taxes';
const refresh = () => { revalidatePath(HOME); revalidatePath('/app/cost/cash-weeks'); revalidatePath('/app/accounting/entries'); };
const back = (f: FormData) => { const b = str(f, 'back'); return b?.startsWith(HOME) ? b : HOME; };

/** The declared amount, the day it was sent and the day it was paid. The entries follow by themselves. */
export async function saveTax(f: FormData) {
  const { supabase, user } = await requireActive(), rule = str(f, 'rule')!, period = str(f, 'period')!;
  const p = { amount: moneyIn(f, 'amount'), filed: str(f, 'filed'), paid: str(f, 'paid'), account: str(f, 'account'), due: str(f, 'due'), note: str(f, 'note'), book: bool(f, 'book') };
  await recall(() => supabase.from('acc_tax_items').select('note').eq('rule_id', rule).eq('period', period));
  const { error } = await supabase.rpc('acc_tax_save', { p_rule: rule, p_period: period, p });
  if (error) fail(error);
  await audit(supabase, user, 'tax_item', `${rule}:${period}`, p);
  refresh();
  ok(p.paid ? tx('Recorded as paid.') : p.filed ? tx('Recorded as sent.') : tx('Saved'), back(f));
}
export async function saveTaxRule(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), freq = str(f, 'freq') ?? 'month', due = num(f, 'due_month');
  const row = { name: str(f, 'name'), freq, after: freq === 'year' ? 0 : num(f, 'after') ?? 1, due_month: freq === 'year' ? due ?? 1 : null, day: num(f, 'day') ?? 0, prior: freq === 'year' && bool(f, 'prior'), source: freq === 'month' ? str(f, 'source') ?? 'manual' : 'manual', pays: bool(f, 'pays'), account: str(f, 'account') ?? '360', since: str(f, 'since') ?? undefined, active: bool(f, 'active') };
  const { data, error } = id ? await supabase.from('acc_tax_rules').update(row).eq('id', id).select('id').maybeSingle() : await supabase.from('acc_tax_rules').insert(row).select('id').maybeSingle();
  if (error) fail(error);
  if (!data) fail(tx('You do not have permission for this action.'));
  await audit(supabase, user, id ? 'tax_rule_change' : 'tax_rule_new', data!.id, row);
  refresh();
  ok(tx('Saved'), `${HOME}?rules=1`);
}
