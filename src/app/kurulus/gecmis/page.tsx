import { PageHead } from '@/components/Shell';
import { Empty, Section } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { fmtDateTime } from '@/lib/format';

const WHAT: Record<string, string> = { org_members: 'Üyelik', org_units: 'Birim', org_modules: 'Modül', access_profiles: 'Yetki profili', profile_permissions: 'Profil yetkisi', member_profiles: 'Kişiye profil', member_overrides: 'Kişiye özel yetki' };
const EV: Record<string, string> = { insert: 'eklendi', update: 'değişti', delete: 'silindi' };

export default async function History() {
  const { supabase, orgId, orgName } = await requireOrg();
  const { data } = await supabase.from('work_events').select('id, at, actor, record_type, event, detail').eq('org_id', orgId).neq('event', 'status').order('id', { ascending: false }).limit(200);
  const ids = Array.from(new Set((data ?? []).map((e) => e.actor).filter(Boolean)));
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, email').in('id', ids) : { data: [] };
  return (
    <div>
      <PageHead title="Değişiklik geçmişi" kicker={orgName} />
      <div className="p-4 sm:p-6">
        <Section title="Son 200 değişiklik" sub="Silinemez" pad={false}>
          {!(data ?? []).length && <Empty compact title="Henüz değişiklik yok" />}
          <ul className="divide-y divide-border/70">
            {(data ?? []).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 px-4 py-2 text-[13px]">
                <span className="w-32 shrink-0 text-[12px] text-muted">{fmtDateTime(e.at)}</span>
                <span className="min-w-0 flex-1">{WHAT[e.record_type] ?? e.record_type} {EV[e.event] ?? e.event}<span className="text-muted"> {(e.detail as any)?.name ?? (e.detail as any)?.permission ?? (e.detail as any)?.module ?? ''}</span></span>
                <span className="text-[12px] text-muted">{(people ?? []).find((p) => p.id === e.actor)?.email ?? 'sistem'}</span>
              </li>))}
          </ul>
        </Section>
      </div>
    </div>
  );
}
