import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { boardAccess } from '@/lib/board-access';
import { orgChart } from '@/lib/orgchart';
import OrgChart from './OrgChart';
import { APPS, orgApps } from '@/lib/apps-server';
import { loadEff, modOfPath, PMODS } from '@/lib/perms';

/** Girişte ilk ekran: Firma → Grup → Proje → Departman şeması ve seçilen düzeyin panosu. Veri RLS ile sınırlıdır. */
export default async function Organizasyon() {
  const { supabase, user, profile } = await requireActive();
  const [access, { data: orgId }, open, eff] = await Promise.all([boardAccess(supabase, user.id, profile.role === 'admin'), supabase.rpc('current_org'), orgApps(supabase), loadEff(supabase, user.id, profile.role)]);
  // Firmada açık ve kullanıcının görebildiği bütün modüller (modül seçim ekranıyla aynı kural).
  const hidden = eff.restricted ? PMODS.filter((m) => !eff.mod(m.key).view).map((m) => m.key) : [];
  const mods = APPS.filter((a) => open.includes(a.key) && a.groups({}).some((g) => g.items.some((it) => { const m = modOfPath(it.href.split('?')[0]); return !m || !hidden.includes(m.key); })));
  const { data: org } = orgId ? await supabase.from('organizations').select('name').eq('id', orgId).maybeSingle() : { data: null };
  const nodes = await orgChart(supabase, org?.name ?? '', access, mods);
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
