import type { SupabaseClient } from '@supabase/supabase-js';
import { notify } from './notify';
import { tx } from './tx';

/** The result of an order or requisition → the person who sent it, with the reason. A notice never stops the decision itself. */
export async function tellSender(s: SupabaseClient, actorId: string, r: { link: string; number: string; decision: string; remarks?: string | null; sender?: string | null }) {
  if (!r.sender || r.sender === actorId) return;
  const n = r.number, title = r.decision === 'approved' ? tx('Approved: {n}', { n }) : r.decision === 'declined' ? tx('Rejected: {n}', { n }) : tx('Put on hold: {n}', { n });
  try { await notify(s, { event: 'closed', userIds: [r.sender], actorId, link: r.link, title, body: r.remarks ?? undefined }); } catch { /* the decision stands */ }
}
