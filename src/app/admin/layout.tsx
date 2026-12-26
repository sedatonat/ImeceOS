import Shell from '@/components/Shell';
import AdminTabs from '@/components/AdminTabs';
import { requireAdmin } from '@/lib/session';
import { shellCounts } from '@/lib/counts';
import { menuRights } from '@/lib/apps-server';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, profile } = await requireAdmin();
  const [counts, { enabled }] = await Promise.all([shellCounts(supabase, true), menuRights(supabase, user.id, profile.role)]);
  return <Shell profile={profile} counts={counts} enabled={enabled}><AdminTabs pending={counts.pending} />{children}</Shell>;
}
