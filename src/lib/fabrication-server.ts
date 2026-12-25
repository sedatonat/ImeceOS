import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import type { BoardRow, Load, Lot, Move, Pace, Piece, Zone, ZoneSum } from './fabrication';

const all = async <T>(q: () => any, key = 'id'): Promise<T[]> => { const { data, error } = await fetchAll<T>(q, key); if (error) throw new Error(error.message); return data; };
const nums = <T extends Record<string, any>>(r: T, ...keys: (keyof T)[]): T => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, r[k] === null || r[k] === undefined ? null : Number(r[k])])) });
const of = <T>(s: SupabaseClient, table: string, cols: string, project?: string) => all<T>(() => { const q = s.from(table).select(cols); return project ? q.eq('project_id', project) : q; });
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'tr', { numeric: true });
export const PIECE = 'id, project_id, lot_id, zone_id, load_id, mark, seq, name, size, weight_kg, document_id, line, stage, stage_on, fix, fix_on, note, token, lot_number, lot_title, kind, has_cut, has_coat, zone_name, crane_on, doc_number, doc_title, made_rev, valid_rev, valid_on, load_number, sent_on, arrived_on, next, ready, old';
export const toPiece = (r: any): Piece => nums(r as Piece, 'weight_kg');

export const loadLots = async (s: SupabaseClient, project?: string) => (await of<Lot>(s, 'fb_lots', 'id, project_id, number, title, kind, has_cut, has_coat, vendor_id, po_id, due_on, note, closed_on', project)).sort((a, b) => (a.closed_on ? 1 : 0) - (b.closed_on ? 1 : 0) || (a.due_on ?? '9').localeCompare(b.due_on ?? '9') || a.number.localeCompare(b.number));
export const loadZones = async (s: SupabaseClient, project?: string) => (await of<Zone>(s, 'fb_zones', 'id, project_id, name, crane_on, per_day, crane_id, activity_id, location_id, note', project)).map((r) => nums(r, 'per_day')).sort(byName);
export const loadLoads = async (s: SupabaseClient, project?: string) => (await of<Load>(s, 'fb_loads', 'id, project_id, number, planned_on, plate, driver, truck_id, sent_on, arrived_on, note', project)).sort((a, b) => b.number.localeCompare(a.number, 'tr', { numeric: true }));
/** How many pieces of each job stand at each step. */
export const loadBoard = async (s: SupabaseClient, project?: string) => (await all<BoardRow>(() => s.rpc('fb_board', { p_project: project ?? null }).order('stage'), 'lot_id')).map((r) => nums(r, 'n', 'kg', 'fixes', 'olds'));
export const loadPace = async (s: SupabaseClient, project?: string) => new Map((await all<Pace>(() => s.rpc('fb_pace', { p_project: project ?? null }), 'lot_id')).map((p) => [p.lot_id, p]));
export const loadZoneSums = async (s: SupabaseClient, project?: string) => new Map((await all<ZoneSum>(() => s.rpc('fb_zone_state', { p_project: project ?? null }), 'zone_id')).map((z) => [z.zone_id, nums(z, 'kg', 'set_kg', 'here_kg', 'row_kg')]));
export async function loadMoves(s: SupabaseClient, piece: string): Promise<Move[]> {
  const { data } = await s.from('fb_moves').select('id, piece_id, step, on_day, load_id, note, by_user, at').eq('piece_id', piece).order('at', { ascending: false }).order('id').limit(200);
  return (data ?? []) as Move[];
}
export type Crane = { id: string; code: string; name: string; rate_day: number | null; currency: string | null; project_id: string | null };
/** Our own and hired cranes, for the zone they are called to. */
export async function loadCranes(s: SupabaseClient): Promise<Crane[]> {
  return (await all<Crane & { eq_classes: { grp: string } | null }>(() => s.from('eq_assets').select('id, code, name, rate_day, currency, project_id, eq_classes!inner(grp)').eq('eq_classes.grp', 'LIFT'))).map((c) => nums(c, 'rate_day')).sort((a, b) => a.code.localeCompare(b.code));
}
