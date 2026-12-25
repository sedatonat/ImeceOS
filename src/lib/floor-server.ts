import type { SupabaseClient } from '@supabase/supabase-js';
import { fxTo } from './finance';
import { floorOf, type Floor, type FloorAnswer, type FloorFacts } from './floor';

const NUMS: (keyof FloorFacts)[] = ['sold_amount', 'sold_list', 'sold_m2', 'left_list', 'left_m2', 'new_amount', 'new_m2'];

/** Every building with units to sell: what was sold, what is left, its cost as entered, and the lowest price that comes out of it. */
export async function loadFloors(s: SupabaseClient, today: string): Promise<{ x: FloorFacts; f: Floor | null; a: FloorAnswer | null }[]> {
  const [facts, floors] = await Promise.all([s.rpc('re_floor_facts'), s.from('re_floors').select('building_id, share_pct, cost, land, other, sell_pct, margin_pct, month_cost, last_sale, note, updated_by, updated_at')]);
  for (const r of [facts, floors]) if (r.error) throw new Error(r.error.message);
  const rows = ((facts.data ?? []) as FloorFacts[]).map((x) => ({ ...x, ...Object.fromEntries(NUMS.map((k) => [k, Number(x[k] ?? 0)])) }) as FloorFacts), rate = new Map<string, number>();
  for (const c of new Set(rows.map((x) => x.currency))) rate.set(c, c === 'TRY' ? 1 : (await fxTo(s, c)).rate('TRY'));
  return rows.map((x) => {
    const r = (floors.data ?? []).find((y: any) => y.building_id === x.building_id) as Floor | undefined;
    const f = r ? { ...r, share_pct: r.share_pct === null ? null : Number(r.share_pct), cost: r.cost === null ? null : Number(r.cost), land: Number(r.land), other: Number(r.other), sell_pct: Number(r.sell_pct), margin_pct: Number(r.margin_pct), month_cost: Number(r.month_cost) } : null;
    return { x, f, a: f ? floorOf(f, x, rate.get(x.currency) ?? 1, today) : null };
  });
}
