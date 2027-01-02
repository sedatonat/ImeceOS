'use server';
import { revalidatePath } from 'next/cache';
import { fail } from '@/lib/fail';
import { num, str } from '@/lib/form';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const CODES = ['OTIF', 'SC_LEAD', 'SC_SAVING', 'SC_RISK', 'SC_AUCTION', 'SC_AUCTION_GAIN', 'SC_TRIPS', 'SC_GATE', 'SC_ASTOCK', 'SC_IDLE', 'SC_COUNT'];

/** Target and alarm line of a scorecard measure. The database allows only holders of procurement.kpi_targets.manage. */
export async function saveScoreTarget(f: FormData) {
  const { supabase } = await requireActive();
  const code = str(f, 'code') ?? '', target = num(f, 'target'), alarm = num(f, 'alarm'), direction = str(f, 'direction') === 'lower' ? 'lower' : 'higher';
  if (!CODES.includes(code) || target === null || target === undefined || alarm === null || alarm === undefined) fail(tx('Enter a target and an alarm value.'));
  if (direction === 'higher' ? alarm! > target! : alarm! < target!) fail(direction === 'higher' ? tx('The alarm value must be below the target.') : tx('The alarm value must be above the target.'));
  const row = { target, amber_band: Math.abs(target! - alarm!), direction, updated_at: new Date().toISOString() };
  const { data: cur } = await supabase.from('kpi_targets').select('id').eq('code', code).maybeSingle();
  const { data, error } = cur ? await supabase.from('kpi_targets').update(row).eq('id', cur.id).select('id') : await supabase.from('kpi_targets').insert({ code, ...row }).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('You do not have permission to change targets.'));
  revalidatePath('/app/supply-chain/scorecard'); revalidatePath('/app/kpi');
}
