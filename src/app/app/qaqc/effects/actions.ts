'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { str } from '@/lib/form';
import { NCR_BASE } from '@/lib/ncr';
import { recall } from '@/lib/recall';
import { displayName, requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HOME = '/app/qaqc/effects';

/** Judges one report or several at once: it held, or it did not; with the proof, and what kind of correction it was. */
export async function judge(f: FormData) {
  const { supabase, user, profile } = await requireActive(), ids = f.getAll('id').map(String).filter(Boolean), result = str(f, 'result'), note = str(f, 'note'), kind = str(f, 'kind');
  if (!ids.length) fail(tx('Choose at least one report'));
  if (!result && !kind) fail(tx('Choose a result'));
  if (ids.length === 1) await recall(() => supabase.from('ncr').select('effectiveness_note').eq('id', ids[0]));
  const { data, error } = await supabase.rpc('qc_effect_save', { p_ids: ids, p_result: result, p_note: note, p_kind: kind });
  if (error) fail(error);
  if (result) {
    const line = [tx('Effectiveness check: {v0} · {v1}', { v0: result === 'effective' ? tx('effective') : tx('not effective'), v1: displayName(profile) }), note].filter(Boolean).join(' · ');
    await supabase.from('ncr_entries').insert(ids.map((ncr_id) => ({ ncr_id, kind: 'system', body: line })));
  }
  await audit(supabase, user, 'ncr_effect', ids[0], { result, n: data });
  for (const p of [HOME, '/app/alerts', NCR_BASE, ...ids.slice(0, 20).map((id) => `${NCR_BASE}/${id}`)]) revalidatePath(p);
  ok(Number(data) > 1 ? tx('{n} reports are judged.', { n: Number(data) }) : tx('Saved'), str(f, 'back') ?? HOME);
}
