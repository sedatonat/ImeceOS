import { cache } from 'react';
import { requireActive } from './session';
import { PULSE_DAYS, stockRows, type Move, type RawStock, type Warehouse } from './wms-pages';

const MISSING = new Set(['PGRST202', '42883']);

/** Warehouses under the name of their project; the shelf codes in order. */
export const loadWarehouses = cache(async (): Promise<Warehouse[]> => {
  const { supabase } = await requireActive();
  const [{ data: wh }, { data: prj }, { data: loc }] = await Promise.all([
    supabase.from('warehouses').select('id, code, name, project_id').order('code'), supabase.from('projects').select('id, name'),
    supabase.from('locations').select('warehouse_id, code').order('code').limit(1000),
  ]);
  const project = new Map((prj ?? []).map((p) => [p.id, p.name])), perProject = new Map<string, number>();
  for (const w of wh ?? []) if (w.project_id) perProject.set(w.project_id, (perProject.get(w.project_id) ?? 0) + 1);
  // Two warehouses of one project keep their own names, otherwise they could not be told apart.
  return (wh ?? []).map((w) => ({ id: w.id, code: w.code, name: (perProject.get(w.project_id) === 1 && project.get(w.project_id)) || w.name, shelves: (loc ?? []).filter((l) => l.warehouse_id === w.id).map((l) => l.code) }));
});

/** Everything in stock. ready = false until migration 0118 is installed. */
export async function loadStock() {
  const { supabase } = await requireActive();
  const [{ data, error }, all] = await Promise.all([supabase.rpc('wms_stock'), loadWarehouses()]);
  if (error && !MISSING.has(error.code)) throw new Error(error.message);
  const { items, stock } = stockRows((data as RawStock | null) ?? { items: [], places: [] }), used = new Set(stock.map((s) => s.wh));
  return { ready: !error, items, stock, warehouses: all.filter((w) => used.has(w.id)) };
}

export async function loadMoves(): Promise<{ ready: boolean; moves: Move[]; warehouses: Warehouse[] }> {
  const { supabase } = await requireActive();
  const [{ data, error }, all] = await Promise.all([supabase.rpc('wms_moves', { p_days: PULSE_DAYS }), loadWarehouses()]);
  if (error && !MISSING.has(error.code)) throw new Error(error.message);
  const moves = (data as Move[] | null) ?? [], used = new Set(moves.map((m) => m.wh));
  return { ready: !error, moves, warehouses: all.filter((w) => used.has(w.id)) };
}
