import { PageHead } from '@/components/Shell';
import { Empty, Section } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { fmtDateTime } from '@/lib/format';
import { tx, L } from '@/lib/tx';

const WHAT: Record<string, string> = L({ org_members: 'Membership', org_units: 'Unit', org_modules: 'Module', access_profiles: 'Permission profile', profile_permissions: 'Profile permission', member_profiles: 'Profile to person', member_overrides: 'Personal permission' });
const EV: Record<string, string> = L({ insert: 'added', update: 'changed', delete: 'deleted' }, true);

export default async function History() {
  const { supabase, orgId, orgName } = await requireOrg();
  const { data } = await supabase.from('work_events').select('id, at, actor, record_type, event, detail').eq('org_id', orgId).neq('event', 'status').order('id', { ascending: false }).limit(200);
  const ids = Array.from(new Set((data ?? []).map((e) => e.actor).filter(Boolean)));
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, email').in('id', ids) : { data: [] };
  return (
    <div>
      <PageHead title={tx('Change history')} kicker={orgName} />
      <div className="p-4 sm:p-6">
        <Section title={tx('Last 200 changes')} sub={tx('Cannot be deleted')} pad={false}>
          {!(data ?? []).length && <Empty compact title={tx('No changes yet')} />}
          <ul className="divide-y divide-border/70">
            {(data ?? []).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 px-4 py-2 text-[13px]">
                <span className="w-32 shrink-0 text-[12px] text-muted">{fmtDateTime(e.at)}</span>
                <span className="min-w-0 flex-1">{WHAT[e.record_type] ?? e.record_type} {EV[e.event] ?? e.event}<span className="text-muted"> {(e.detail as any)?.name ?? (e.detail as any)?.permission ?? (e.detail as any)?.module ?? ''}</span></span>
                <span className="text-[12px] text-muted">{(people ?? []).find((p) => p.id === e.actor)?.email ?? tx('system')}</span>
              </li>))}
          </ul>
        </Section>
      </div>
    </div>
  );
}
