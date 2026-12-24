import Shell from '@/components/Shell';
import { requireOrg } from '@/lib/org';
import { shellCounts } from '@/lib/counts';
import OrgTabs from './OrgTabs';

export const dynamic = 'force-dynamic';

export default async function OrgLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile, orgName, can } = await requireOrg();
  const counts = await shellCounts(supabase, profile.role === 'admin');
  return <Shell profile={profile} counts={counts}><OrgTabs name={orgName} users={can.users} events={can.events} work={can.work} exportAll={can.exportAll} />{children}</Shell>;
}
