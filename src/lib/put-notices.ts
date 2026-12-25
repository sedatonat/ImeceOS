import type { SupabaseClient } from '@supabase/supabase-js';

/** Writes the rows and returns the ones that are new. They belong to other people, whom a signed-in sender cannot read back: `notice_send` writes them for the sender's organisation.
 *  The server's own client (answers by e-mail) has no organisation and writes to the table. */
export async function putNotices(s: SupabaseClient, rows: Record<string, unknown>[]): Promise<{ id: string; user_id: string; emailed_at: string | null; push_wanted: boolean }[]> {
  const { data: org } = await s.rpc('current_org');
  const { data } = org ? await s.rpc('notice_send', { p: rows })
    : await s.from('notifications').upsert(rows, { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('id, user_id, emailed_at, push_wanted');
  return data ?? [];
}
