import { requireActive } from '@/lib/session';
import type { Row } from '@/lib/approval-tracker';
import Tracker from './Tracker';

/** What I sent for approval and at whom it waits; with the permission, everything that waits in the company. */
export default async function Page({ searchParams: sp }: { searchParams: { v?: string } }) {
  const { supabase, profile } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const { data: may } = await supabase.rpc('has_perm', { p_org: org, p_key: 'rapor.approvals.view' });
  const all = sp.v === 'all' && !!may;
  const { data, error } = await supabase.rpc('approval_tracker', { p_all: all });
  if (error) throw new Error(error.message);
  return <Tracker key={String(all)} rows={(data ?? []) as Row[]} all={all} mayAll={!!may} admin={profile.role === 'admin'} now={Date.now()} />;
}
