import type { SupabaseClient } from '@supabase/supabase-js';
import { shellData } from './shell-data';

export async function shellCounts(supabase: SupabaseClient, isAdmin: boolean, userId?: string) {
  const d = await shellData(supabase);
  if (d) return { ...d.counts, pending: isAdmin ? d.counts.pending : null, dccOpen: userId ? d.counts.dccOpen : null, dccTasks: userId ? d.counts.dccTasks : null };
  const head = { count: 'exact' as const, head: true };
  const [mrOpen, mrWaiting, poOpen, rfqOpen, pending, notif, dccOpen, dccTasks, msg, decide] = await Promise.all([
    supabase.from('mr').select('id', head).in('status', ['draft', 'waiting', 'approved']),
    supabase.from('mr').select('id', head).eq('status', 'waiting'),
    supabase.from('po').select('id', head).in('status', ['draft', 'waiting', 'approved']),
    supabase.from('rfq_r').select('id', head).eq('status', 'open'),
    isAdmin ? supabase.from('profiles').select('id', head).eq('status', 'pending') : Promise.resolve({ count: null }),
    supabase.rpc('notice_count').then((r) => ({ count: (r.data as number | null) ?? null })), // topics with something new (0125)
    userId ? supabase.from('dc_mail_recipients').select('id', head).eq('user_id', userId).is('read_at', null) : Promise.resolve({ count: null }), // unread DCC
    userId ? supabase.from('dc_review_tasks').select('id', head).eq('user_id', userId).eq('status', 'pending') : Promise.resolve({ count: null }),
    supabase.rpc('msg_unread').then((r) => r, () => ({ data: null })), // unread messages (0114)
    supabase.rpc('approval_count').then((r) => r, () => ({ data: null })), // waits for my decision (0173)
  ]);
  return { mrOpen: mrOpen.count, mrWaiting: mrWaiting.count, poOpen: poOpen.count, rfqOpen: rfqOpen.count, pending: pending.count, notif: notif.count, dccOpen: dccOpen.count, dccTasks: dccTasks.count, msg: (msg as any).data ?? null, decide: (decide as any).data ?? null };
}
