// Reads the confirmations of documents (0168).
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';
import { WORK_TYPES, type MyRead, type ReadDoc, type Reader } from './reads';

export type ReadRule = { days: number; users: string[]; crews: string[]; note: string | null };
const rows = async <T,>(call: () => any): Promise<T[]> => { const { data, error } = await fetchAll(call, null); if (error) throw new Error(error.message); return (data ?? []) as T[]; };
export const loadReadDocs = (s: SupabaseClient, project?: string | null) => rows<ReadDoc>(() => s.rpc('dc_read_list', { p_project: project ?? null }));
export const loadReaders = (s: SupabaseClient, document: string) => rows<Reader>(() => s.rpc('dc_read_people', { p_document: document }));
export const loadMyReads = async (s: SupabaseClient): Promise<MyRead[]> => ((await s.rpc('dc_read_mine')).data ?? []) as MyRead[];
export async function loadReadRule(s: SupabaseClient, document: string): Promise<ReadRule | null> {
  const { data } = await s.from('dc_read_rules').select('days, users, crews, note').eq('document_id', document).maybeSingle();
  return data as ReadRule | null;
}
/** Documents about the way of working that became valid lately and that nobody was asked to read. */
export async function loadUnread(s: SupabaseClient, since: string, project?: string | null) {
  let q = s.from('v_en_documents').select('id, project_id, number, title, site_rev, site_done').in('doc_type', WORK_TYPES).gte('stage', 2).gte('site_done', since).order('site_done', { ascending: false }).order('id').limit(200);
  if (project) q = q.eq('project_id', project);
  const { data } = await q, list = (data ?? []) as { id: string; project_id: string; number: string; title: string; site_rev: string | null; site_done: string }[];
  if (!list.length) return [];
  const { data: ruled } = await s.from('dc_read_rules').select('document_id').in('document_id', list.map((d) => d.id)), has = new Set((ruled ?? []).map((r) => r.document_id));
  return list.filter((d) => !has.has(d.id));
}
/** Crews that worked on the site in the last month, with their firms. */
export async function loadCrews(s: SupabaseClient, project: string, since: string): Promise<string[]> {
  const { data } = await s.from('timesheets').select('crew').eq('project_id', project).gte('work_date', since).not('crew', 'is', null).order('work_date', { ascending: false }).order('id').limit(400);
  return [...new Set((data ?? []).map((t) => t.crew as string))].sort((a, b) => a.localeCompare(b, 'tr'));
}
