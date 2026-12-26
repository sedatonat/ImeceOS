import Shell from '@/components/Shell';
import { requireOrg } from '@/lib/org';
import { shellCounts } from '@/lib/counts';
import { menuRights } from '@/lib/apps-server';
import OrgTabs from './OrgTabs';

export const dynamic = 'force-dynamic';

export default async function OrgLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, profile, orgName, can } = await requireOrg();
  const [counts, { hidden, enabled }] = await Promise.all([shellCounts(supabase, profile.role === 'admin'), menuRights(supabase, user.id, profile.role)]);
  return <Shell profile={profile} counts={counts} hidden={hidden} enabled={enabled} orgName={orgName}><OrgTabs name={orgName} users={can.users} events={can.events} work={can.work} exportAll={can.exportAll} />{children}</Shell>;
}
