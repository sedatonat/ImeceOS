import { cache } from 'react';
import { redirect } from 'next/navigation';
import { whoAsks } from '@/lib/supabase/who';
import { createClient } from '@/lib/supabase/server';

export type Profile = {
  read_only?: boolean;
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  provider: string | null;
  status: 'pending' | 'active' | 'rejected' | 'suspended';
  role: 'user' | 'manager' | 'admin';
  company: string | null;
  department: string | null;
  title: string | null;
  note: string | null;
  decided_at: string | null;
  reject_reason: string | null;
  last_seen_at: string | null;
  created_at: string;
  menu_stars?: string[] | null;
};

export function displayName(p: Pick<Profile, 'first_name' | 'last_name' | 'email'>) {
  const n = [p.first_name, p.last_name].filter(Boolean).join(' ').trim();
  return n || p.email;
}

/** Returns the active user and profile; otherwise redirects to the right page. */
/** Layout and page share one query within a request (React cache). */
export const requireActive = cache(async () => {
  const supabase = createClient();
  const { user, busy } = await whoAsks(supabase);
  if (busy) throw new Error('The sign-in service did not answer');
  if (!user) redirect('/');
  const { data: profile, error } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle<Profile>();
  if (error) throw new Error(error.message);
  if (!profile || profile.status === 'pending') redirect('/pending-approval');
  if (profile.status !== 'active') redirect('/account-closed');
  return { supabase, user, profile };
});

export async function requireAdmin() {
  const ctx = await requireActive();
  if (ctx.profile.role !== 'admin') redirect('/app');
  return ctx;
}
