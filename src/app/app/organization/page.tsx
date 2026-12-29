import { tx } from '@/lib/tx';
import { PageHead } from '@/components/Shell';
import { SiteLinks } from '@/components/SiteLinks';
import { Empty } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { boardAccess } from '@/lib/board-access';
import { orgChart } from '@/lib/orgchart';
import { packChart } from '@/lib/orgchart-pack';
import OrgChart from './OrgChart';
import { APPS, orgApps } from '@/lib/apps-server';
import { shellData } from '@/lib/shell-data';
import { loadEff, modOfPath, PMODS } from '@/lib/perms';

/** First screen after sign-in: Company → Group → Project → Department chart and the dashboard of the selected level. Data is limited by RLS. */
export default async function Organizasyon() {
  const { supabase, user, profile } = await requireActive();
  const d = await shellData(supabase);
  const [access, { data: orgId }, open, eff] = await Promise.all([boardAccess(supabase, user.id, profile.role === 'admin'), d ? { data: d.org_id } : supabase.rpc('current_org'), orgApps(supabase), loadEff(supabase, user.id, profile.role)]);
  // All modules enabled for the company and visible to the user (same rule as the module picker).
  const hidden = eff.restricted ? PMODS.filter((m) => !eff.mod(m.key).view).map((m) => m.key) : [];
  const mods = APPS.filter((a) => open.includes(a.key) && a.groups({}).some((g) => g.items.some((it) => { const m = modOfPath(it.href.split('?')[0]); return !m || !hidden.includes(m.key); })));
  const { data: org } = d ? { data: d.org } : orgId ? await supabase.from('organizations').select('name').eq('id', orgId).maybeSingle() : { data: null };
  const nodes = await orgChart(supabase, org?.name ?? '', access, mods);
  return (
    <div>
      <PageHead title={tx('Organisation chart')} kicker={tx('Company · Group · Project · Department')} sub={tx('Click a box to open the dashboard for that level.')}>
        <SiteLinks />
      </PageHead>
      {nodes.length === 1
        ? <div className="p-6"><Empty title={tx('No active projects yet')} text={tx('Add a project under Master data › Projects.')} /></div>
        : <OrgChart chart={packChart(nodes)} />}
    </div>
  );
}
