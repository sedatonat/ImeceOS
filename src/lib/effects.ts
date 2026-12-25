// Did the correction hold? (0169) A closed quality report is judged by what came after it: the same fault again, or not.
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import { L } from './tx';

export const FIX_KINDS = ['training', 'check', 'method', 'supplier', 'document', 'talk', 'repair'] as const;
export type FixKind = (typeof FIX_KINDS)[number];
export const FIX_KIND = L({ training: 'Crew trained', check: 'New check added', method: 'Method or material changed', supplier: 'Supplier warned or changed', document: 'Drawing or paper corrected', talk: 'Talked with the crews', repair: 'Only the place repaired' }) as Record<FixKind, string>;
export type Again = { id: string; number: string; title: string; on: string };
export type Effect = {
  id: string; project_id: string; vendor_id: string | null; number: string; title: string; cause: string | null; fix: string | null; fix_kind: FixKind | null; raised_on: string; closed_on: string; check_on: string | null;
  result: 'effective' | 'not_effective' | null; checked_on: string | null; checked_by: string | null; note: string | null; again: number; again_on: string | null; again_list: Again[] | null; until_on: string;
};
/** due = somebody has to judge it now · wait = its day has not come · back = called good, and then the same fault came · failed = did not hold · held = good and quiet. */
export type EffectState = 'due' | 'back' | 'failed' | 'held' | 'wait';
export const EFFECT_STATES: EffectState[] = ['due', 'back', 'failed', 'held', 'wait'];

/** Closed reports since a day, each with the same faults that came afterwards. */
export async function loadEffects(s: SupabaseClient, from: string): Promise<Effect[]> {
  const { data, error } = await fetchAll<Effect>(() => s.rpc('qc_effects', { p_from: from }));
  if (error) throw new Error(error.message);
  return data;
}

/** A good result counts as shaken when the fault came after it was given, or when it was given against the facts without a word. */
export function stateOf(e: Effect, today: string): EffectState {
  if (!e.result) return !e.check_on || e.check_on <= today || e.again > 0 ? 'due' : 'wait';
  if (e.result === 'not_effective') return 'failed';
  return e.again > 0 && (!e.note || !e.checked_on || e.again_on! > e.checked_on) ? 'back' : 'held';
}
/** Whether the time of watching is over, so that "nothing came" means something. */
export const watched = (e: Effect, today: string) => e.again > 0 || e.until_on < today;

export type Hold = { key: string; n: number; held: number; pct: number };
/** For every kind of correction (or cause): how many of them kept the fault away. Only reports whose time of watching is over. */
export function holds(rows: Effect[], today: string, key: (e: Effect) => string | null): Hold[] {
  const by = new Map<string, { n: number; held: number }>();
  for (const e of rows) { const k = key(e); if (!k || !watched(e, today)) continue; const h = by.get(k) ?? { n: 0, held: 0 }; h.n++; if (!e.again) h.held++; by.set(k, h); }
  return [...by].map(([k, h]) => ({ key: k, ...h, pct: Math.round((h.held / h.n) * 100) })).sort((a, b) => b.pct - a.pct || b.n - a.n || a.key.localeCompare(b.key));
}
/** The first to look at stands on top: what came again most often, then the oldest. */
export const byNeed = (a: Effect, b: Effect) => b.again - a.again || (a.check_on ?? a.closed_on).localeCompare(b.check_on ?? b.closed_on) || a.number.localeCompare(b.number);
