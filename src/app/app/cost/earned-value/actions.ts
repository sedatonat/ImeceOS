'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { tx } from '@/lib/tx';

/** Earned value alert thresholds per project (fin_settings, 0085). The fin_settings RLS decides who may change them. */
export async function saveEvmThresholds(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id')!;
  const cpi = num(f, 'evm_cpi_alert') ?? 0.9, spi = num(f, 'evm_spi_alert') ?? 0.9;
  if (!(cpi > 0 && cpi <= 2 && spi > 0 && spi <= 2)) fail(tx('Thresholds must be between 0 and 2.'));
  const { error } = await supabase.from('fin_settings').upsert({ project_id, evm_cpi_alert: cpi, evm_spi_alert: spi, updated_at: new Date().toISOString() });
  if (error) fail(error.message);
  revalidatePath('/app/cost/earned-value');
}
