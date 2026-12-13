'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';

const KINDS = ['STATUS', 'PHOTO', 'FUEL', 'REST', 'BORDER', 'DELAY', 'DAMAGE'];

/** Şoför uygulamasından hızlı bildirim: lg_driver_report'a yazılır, ofis ekranında hemen görünür. */
export async function addDriverReport(trip: string, kind: string, text: string) {
  const { supabase } = await requireActive();
  if (!KINDS.includes(kind) || !trip || !text.trim()) return { ok: false, error: 'Geçersiz bildirim' };
  const { error } = await supabase.from('lg_driver_report').insert({ trip_code: trip, kind, text: text.trim().slice(0, 500), ts: new Date().toISOString() });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/app/tracking'); revalidatePath('/app/tracking/driver');
  return { ok: true };
}
