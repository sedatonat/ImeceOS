'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';

const KINDS = ['STATUS', 'PHOTO', 'FUEL', 'REST', 'BORDER', 'DELAY', 'DAMAGE'];

/** Quick report from the driver app: written to lg_driver_report and shown on the office screen at once. */
export async function addDriverReport(trip: string, kind: string, text: string) {
  const { supabase } = await requireActive();
  if (!KINDS.includes(kind) || !trip || !text.trim()) return { ok: false, error: tx('Invalid report') };
  const { error } = await supabase.from('lg_driver_report').insert({ trip_code: trip, kind, text: text.trim().slice(0, 500), ts: new Date().toISOString() });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/app/tracking'); revalidatePath('/app/tracking/driver');
  return { ok: true };
}
