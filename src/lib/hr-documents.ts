import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './fetch-all';

export type DueDocument = { employee_id: string; name: string; expires_on: string };

/** Documents of today's employees that have run out or run out within 30 days (0124); only the newest one of each name counts.
 *  They are read whole and compared as they are shown: with the English interface names arrive translated, so the database cannot be asked for one of them. */
export async function documentsDue(s: SupabaseClient): Promise<DueDocument[]> {
  const { data, error } = await fetchAll<DueDocument>(() => s.rpc('hr_document_watch').order('name'), 'employee_id');
  if (error) throw new Error(error.message);
  return data;
}
