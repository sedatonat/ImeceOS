import Shell from '@/components/Shell';
import AdminTabs from '@/components/AdminTabs';
import { requireAdmin } from '@/lib/session';
import { shellCounts } from '@/lib/counts';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile } = await requireAdmin();
  const counts = await shellCounts(supabase, true);
  return <Shell profile={profile} counts={counts}><AdminTabs pending={counts.pending} />{children}</Shell>;
}
