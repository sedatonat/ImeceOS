import { PageHead } from '@/components/Shell';
import { Empty, Section } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { fmtDateTime } from '@/lib/format';
import { roleLabel } from '@/lib/approval';
import { displayName } from '@/lib/session';
import { tx, L } from '@/lib/tx';

const WHAT: Record<string, string> = L({ org_members: 'Membership', org_units: 'Unit', org_modules: 'Module', access_profiles: 'Permission profile', profile_permissions: 'Profile permission', member_profiles: 'Profile to person', member_overrides: 'Personal permission', approval_matrix: 'Approval step', user_roles: 'Approval role' });
const EV: Record<string, string> = L({ insert: 'added', update: 'changed', delete: 'deleted' }, true);

export default async function History() {
  const { supabase, orgId, orgName } = await requireOrg();
  const { data } = await supabase.from('work_events').select('id, at, actor, record_type, event, detail').eq('org_id', orgId).neq('event', 'status').order('id', { ascending: false }).limit(200);
  const ids = Array.from(new Set((data ?? []).flatMap((e) => [e.actor, (e.detail as any)?.user_id]).filter(Boolean)));
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, first_name, last_name, email').in('id', ids) : { data: [] };
  const name = (id?: string) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : undefined; };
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
                <span className="min-w-0 flex-1">{WHAT[e.record_type] ?? e.record_type} {EV[e.event] ?? e.event}<span className="text-muted"> {(e.detail as any)?.name ?? (e.detail as any)?.permission ?? (e.detail as any)?.module ?? [(e.detail as any)?.role_name && roleLabel((e.detail as any).role_name), name((e.detail as any)?.user_id)].filter(Boolean).join(' · ')}</span></span>
                <span className="text-[12px] text-muted">{name(e.actor) ?? tx('system')}</span>
              </li>))}
          </ul>
        </Section>
      </div>
    </div>
  );
}
