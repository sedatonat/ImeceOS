import type { SupabaseClient } from '@supabase/supabase-js';

export async function shellCounts(supabase: SupabaseClient, isAdmin: boolean, userId?: string) {
  const head = { count: 'exact' as const, head: true };
  const [mrOpen, mrWaiting, poOpen, rfqOpen, pending, notif, dccOpen, dccTasks] = await Promise.all([
    supabase.from('mr').select('id', head).in('status', ['draft', 'waiting', 'approved']),
    supabase.from('mr').select('id', head).eq('status', 'waiting'),
    supabase.from('po').select('id', head).in('status', ['draft', 'waiting', 'approved']),
    supabase.from('rfq_r').select('id', head).eq('status', 'open'),
    isAdmin ? supabase.from('profiles').select('id', head).eq('status', 'pending') : Promise.resolve({ count: null }),
    supabase.from('notifications').select('id', head).is('read_at', null), // RLS: yalnız kendi bildirimleri
    userId ? supabase.from('dc_mail_recipients').select('id', head).eq('user_id', userId).is('read_at', null) : Promise.resolve({ count: null }), // DCC okunmamış
    userId ? supabase.from('dc_review_tasks').select('id', head).eq('user_id', userId).eq('status', 'pending') : Promise.resolve({ count: null }),
  ]);
  return { mrOpen: mrOpen.count, mrWaiting: mrWaiting.count, poOpen: poOpen.count, rfqOpen: rfqOpen.count, pending: pending.count, notif: notif.count, dccOpen: dccOpen.count, dccTasks: dccTasks.count };
}
