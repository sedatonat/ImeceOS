import type { SupabaseClient } from '@supabase/supabase-js';
import { tx } from './tx';

/** Files are written to the organization's folder: `<organization>/<path>`. The storage rule (0037) allows no other folder. */
export async function orgPath(sb: SupabaseClient, path: string): Promise<string> {
  const { data, error } = await sb.rpc('current_org');
  if (error || !data) throw new Error(tx('Organisation not found; the file could not be uploaded.'));
  return `${data}/${path}`;
}
