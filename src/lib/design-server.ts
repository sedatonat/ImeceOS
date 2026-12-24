import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from './claims';
import { fetchAll } from './fetch-all';
import { isReady, type Doc, type Iface, type Need, type Print, type Question, type Work } from './design';

const all = async <T>(q: () => any, key = 'id'): Promise<T[]> => { const { data, error } = await fetchAll<T>(q, key); if (error) throw new Error(error.message); return data; };
const DOC = 'id, project_id, number, title, discipline, doc_type, area, wps_code, current_rev_id, first_on, approval_on, site_on, last_stage, weight, owner_id, note, planned, stage, first_done, approval_done, site_done, site_rev, issues, cur_rev, cur_stage, cur_on, work_on, works, place, place_since, next_on';

/** The drawing list of one project, or of every project that is still running. */
export async function loadDocs(s: SupabaseClient, projects: string[]): Promise<Doc[]> {
  return projects.length ? all<Doc>(() => s.from('v_en_documents').select(DOC).in('project_id', projects)) : [];
}
/** Unfinished works that start within some weeks, with the drawings somebody said they need. `known`: that question has been answered, also when the answer is "none".
 *  `docs`: the drawing list when the page has it anyway; without it only the drawings of these works are read. */
export async function loadWorks(s: SupabaseClient, projects: string[], docs: Doc[] | null, today: string, days = 56): Promise<Work[]> {
  if (!projects.length) return [];
  const { data: plans } = await s.from('pl_schedules').select('id, project_id, created_at').in('project_id', projects).order('created_at');
  const main = new Map<string, string>(); for (const p of plans ?? []) if (![...main.values()].includes(p.project_id)) main.set(p.id, p.project_id); // the first schedule of a project is its main one
  if (!main.size) return [];
  const acts = await all<any>(() => s.from('pl_activities').select('id, schedule_id, code, name, start_date, finish_date, progress, wps_code').in('schedule_id', [...main.keys()]).lt('progress', 100).lte('start_date', addDays(today, days)));
  const [needs, said] = await Promise.all([loadNeeds(s, acts.map((a) => a.id)), byParts(acts.map((a) => a.id), (ids) => s.from('pl_constraints').select('activity_id').eq('kind', 'drawing').in('activity_id', ids))]);
  const used = [...new Set(needs.map((n) => n.document_id))], list = docs ?? (used.length ? await all<Doc>(() => s.from('v_en_documents').select(DOC).in('id', used)) : []);
  const doc = new Map(list.map((d) => [d.id, d])), hand = new Set(said.map((x: any) => x.activity_id));
  return acts.map((a) => {
    const list = needs.filter((n) => n.activity_id === a.id).map((n) => doc.get(n.document_id)).filter((d): d is Doc => !!d);
    return { id: a.id, project_id: main.get(a.schedule_id)!, code: a.code, name: a.name, start: a.start_date, finish: a.finish_date, progress: Number(a.progress), wps: a.wps_code, docs: list, ready: list.filter(isReady).length, known: list.length > 0 || hand.has(a.id) };
  }).sort((a, b) => a.start.localeCompare(b.start));
}
const byParts = async (ids: string[], q: (ids: string[]) => PromiseLike<{ data: any[] | null }>) => {
  const parts: string[][] = []; for (let i = 0; i < ids.length; i += 150) parts.push(ids.slice(i, i + 150));
  return (await Promise.all(parts.map((p) => q(p)))).flatMap((r) => r.data ?? []);
};
export const loadNeeds = (s: SupabaseClient, activities: string[]): Promise<Need[]> => byParts(activities, (ids) => s.from('en_needs').select('activity_id, document_id').in('activity_id', ids).limit(1000));
export const loadQuestions = (s: SupabaseClient, project?: string) => all<Question>(() => { const q = s.from('v_en_questions').select('*'); return project ? q.eq('project_id', project) : q; });
export const loadInterfaces = (s: SupabaseClient, project?: string) => all<Iface>(() => { const q = s.from('en_interfaces').select('*'); return project ? q.eq('project_id', project) : q; });
export const loadPrints = (s: SupabaseClient, project?: string) => all<Print>(() => { const q = s.from('v_dc_prints').select('*'); return project ? q.eq('project_id', project) : q; });
/** Projects that are running; a finished one is still reachable by choosing it. */
export async function loadProjects(s: SupabaseClient) {
  const { data } = await s.from('projects').select('id, job_no, name, is_active').order('job_no').limit(500);
  const list = (data ?? []) as { id: string; job_no: string; name: string; is_active: boolean }[], by = new Map(list.map((p) => [p.id, p]));
  return { list, live: list.filter((p) => p.is_active), of: (id?: string | null) => (id ? by.get(id) ?? null : null) };
}
/** Names of the disciplines and document types, as the document centre keeps them. */
export async function loadNames(s: SupabaseClient) {
  const { data } = await s.from('dc_lists').select('list_key, code, label').in('list_key', ['discipline', 'doc_type']).eq('active', true).order('sort').limit(300);
  const of = (k: string) => (data ?? []).filter((x) => x.list_key === k).map((x) => ({ code: x.code as string, label: x.label as string })), disc = of('discipline'), by = new Map(disc.map((d) => [d.code, d.label]));
  return { disciplines: disc, types: of('doc_type'), disc: (c?: string | null) => (c ? by.get(c) ?? c : '—') };
}
