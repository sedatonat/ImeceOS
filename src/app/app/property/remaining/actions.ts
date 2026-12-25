'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { moneyIn, str, within } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

export async function saveFloor(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'building_id')!, own = str(f, 'how') === 'amount';
  const { error } = await supabase.rpc('re_floor_save', { p_building: id, p: { share_pct: own ? null : within(f, 'share_pct', tx('The share'), 0.0001, 100), cost: own ? moneyIn(f, 'cost') : null, land: moneyIn(f, 'land'), other: moneyIn(f, 'other'), sell_pct: within(f, 'sell_pct', tx('Costs of selling'), 0, 50),
    margin_pct: within(f, 'margin_pct', tx('The profit'), 0, 500), month_cost: moneyIn(f, 'month_cost'), last_sale: str(f, 'last_sale'), note: str(f, 'note') } });
  if (error) fail(error);
  await audit(supabase, user, 'floor_save', id);
  for (const p of ['/app/property/remaining', '/app/property', '/app/alerts']) revalidatePath(p);
  ok(tx('Saved'), `/app/property/remaining?b=${id}`);
}
