import type { SupabaseClient } from '@supabase/supabase-js';
import { loadTerms } from './claims-server';
import { cells, warranty, type Block, type Cell, type Cert, type Defect, type FileCount, type Paper, type Step, type Sys, type Target, type Warranty } from './completions';
import { loadProjects } from './design-server';
import { fetchAll } from './fetch-all';
import { todayIst } from './day';

const all = async <T>(q: () => any, key = 'id'): Promise<T[]> => { const { data, error } = await fetchAll<T>(q, key); if (error) throw new Error(error.message); return data; };
const of = <T>(s: SupabaseClient, table: string, cols: string, project?: string, key?: string) => all<T>(() => { const q = s.from(table).select(cols); return project ? q.eq('project_id', project) : q; }, key);

export type Board = { systems: Sys[]; cells: Cell[] };
/** Every system with its certificates, the planned days and what stands before each signature. */
export async function loadBoard(s: SupabaseClient, project?: string): Promise<Board> {
  const [systems, certs, targets, stop] = await Promise.all([
    of<Sys>(s, 'qc_systems', 'id, project_id, parent_id, code, name, kind, discipline', project), of<Cert>(s, 'qc_certificates', 'id, system_id, kind, number, status, signed_on', project),
    all<Target>(() => { const q = s.from('cm_targets').select('system_id, kind, project_id, planned_on, owner_id, note').order('kind'); return project ? q.eq('project_id', project) : q; }, 'system_id'), s.rpc('cm_status', project ? { p_project: project } : {})]);
  if (stop.error) throw new Error(stop.error.message);
  systems.sort((a, b) => a.code.localeCompare(b.code, 'tr', { numeric: true }));
  return { systems, cells: cells(systems, certs, targets, (stop.data ?? []) as Block[], todayIst()) };
}
export const loadSystems = async (s: SupabaseClient, project?: string) => (await of<Sys>(s, 'qc_systems', 'id, project_id, parent_id, code, name, kind, discipline', project)).sort((a, b) => a.code.localeCompare(b.code, 'tr', { numeric: true }));
export const loadSteps = (s: SupabaseClient, project?: string) => of<Step>(s, 'cm_steps', 'id, project_id, system_id, stage, sort, title, planned_on, first_on, done_on, result, tries, witness, vendor_id, owner_id, note', project);
export const loadPapers = (s: SupabaseClient, project?: string) => of<Paper>(s, 'cm_papers', 'id, project_id, system_id, stage, kind, title, needed_on, vendor_id, owner_id, document_id, received_on, accepted_on, note', project);
export const loadDefects = (s: SupabaseClient, project?: string) => of<Defect>(s, 'cm_defects', 'id, project_id, number, system_id, location_id, place, title, detail, reported_on, reported_by, urgent, vendor_id, owner_id, due_on, status, given_on, fixed_on, closed_on, closing_note', project);
export async function loadFileCounts(s: SupabaseClient, project: string): Promise<FileCount[]> {
  const { data, error } = await s.rpc('cm_file_counts', { p_project: project });
  if (error) throw new Error(error.message);
  return (data ?? []) as FileCount[];
}
/** The projects whose warranty time has begun, the one that ends first on top. */
export async function loadWarranties(s: SupabaseClient, today: string, known: Promise<Board> = loadBoard(s)): Promise<Warranty[]> {
  const [board, terms] = await Promise.all([known, loadTerms(s)]), by = new Map<string, Cell[]>();
  for (const c of board.cells) by.set(c.sys.project_id, [...(by.get(c.sys.project_id) ?? []), c]);
  return [...by].map(([p, cs]) => warranty(p, cs, terms.of(p)?.defects_months ?? null, today)).filter((w): w is Warranty => !!w).sort((a, b) => a.until.localeCompare(b.until));
}
/** The firms we work with, to choose from. The candidates of the directory stay out: they are thousands, and nothing was ever agreed with them. */
export async function loadVendors(s: SupabaseClient) {
  const list = (await all<{ id: string; name: string }>(() => s.from('vendors').select('id, name').neq('status', 'candidate'))).sort((a, b) => a.name.localeCompare(b.name, 'tr')), by = new Map(list.map((v) => [v.id, v.name]));
  return { list, name: (id?: string | null) => (id ? by.get(id) ?? '—' : null) };
}
/** The names of a few firms, for a list that shows only those: all firms are thousands. */
export async function vendorNames(s: SupabaseClient, ids: (string | null | undefined)[]) {
  const want = [...new Set(ids.filter((x): x is string => !!x))], { data } = want.length ? await s.from('vendors').select('id, name').in('id', want) : { data: [] };
  const by = new Map((data ?? []).map((v) => [v.id as string, v.name as string]));
  return (id?: string | null) => (id ? by.get(id) ?? '—' : null);
}
export { loadProjects };
