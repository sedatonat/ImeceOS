'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { tx } from '@/lib/tx';

/** Periodic 1–5 rating for HSE / documents / service. One row per person, vendor, period and criterion (re-rating replaces it). */
export async function rateVendorPeriod(f: FormData) {
  const { supabase, user } = await requireActive();
  const vendor_id = str(f, 'vendor_id')!; const period = str(f, 'period')!;
  const rows = ['hse', 'documents', 'service'].map((c) => ({ c, s: num(f, c) })).filter((x) => x.s !== null && x.s !== undefined);
  if (!rows.length) fail(tx('Give at least one score.'));
  for (const r of rows) {
    const { error } = await supabase.from('vendor_period_ratings').upsert({ vendor_id, period, criterion: r.c, score: r.s, comment: str(f, 'comment'), rated_by: user.id }, { onConflict: 'vendor_id,period,criterion,rated_by' });
    if (error) fail(error.message);
  }
  revalidatePath(`/app/vendors/${vendor_id}`); revalidatePath('/app/vendors');
}

/** Scorecard weights and bands: company default (empty category) or per category code. */
export async function saveScoreWeights(f: FormData) {
  const { supabase } = await requireActive();
  const category_code = (str(f, 'category_code') ?? '').trim().toUpperCase() || null;
  const row = { category_code, w_quality: num(f, 'w_quality') ?? 0, w_delivery: num(f, 'w_delivery') ?? 0, w_hse: num(f, 'w_hse') ?? 0, w_documents: num(f, 'w_documents') ?? 0, w_service: num(f, 'w_service') ?? 0, band_preferred: num(f, 'band_preferred') ?? 85, band_approved: num(f, 'band_approved') ?? 60, updated_at: new Date().toISOString() };
  let q = supabase.from('vendor_score_weights').select('id');
  q = category_code ? q.eq('category_code', category_code) : q.is('category_code', null);
  const { data: cur } = await q.maybeSingle();
  const { error } = cur ? await supabase.from('vendor_score_weights').update(row).eq('id', cur.id) : await supabase.from('vendor_score_weights').insert(row);
  if (error) fail(error.message);
  const back = str(f, 'back'); if (back) revalidatePath(back);
  revalidatePath('/app/vendors');
}
