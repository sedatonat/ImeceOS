import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { boardAccess } from '@/lib/board-access';
import { orgChart } from '@/lib/orgchart';
import OrgChart from './OrgChart';

/** Girişte ilk ekran: Firma → Grup → Proje → Departman şeması ve seçilen düzeyin panosu. Veri RLS ile sınırlıdır. */
export default async function Organizasyon() {
  const { supabase, user, profile } = await requireActive();
  const [access, { data: orgId }] = await Promise.all([boardAccess(supabase, user.id, profile.role === 'admin'), supabase.rpc('current_org')]);
  const { data: org } = orgId ? await supabase.from('organizations').select('name').eq('id', orgId).maybeSingle() : { data: null };
  const nodes = await orgChart(supabase, org?.name ?? '', access);
  return (
    <div>
      <PageHead title="Organizasyon" kicker="Firma · Grup · Proje · Departman" sub="Bir kutuya basınca o düzeyin panosu açılır.">
        <Link href="/app?modul=1" className="btn-gold">Modüller</Link>
      </PageHead>
      {nodes.length === 1
        ? <div className="p-6"><Empty title="Henüz aktif proje yok" text="Ana veri › Projeler bölümünden proje ekleyin." /></div>
        : <OrgChart nodes={nodes} />}
    </div>
  );
}
