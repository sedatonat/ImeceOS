import { createClient } from '@/lib/supabase/server';
import { requireActive } from '@/lib/session';
import { myOrg, curProject } from '@/lib/dcc-server';
import { myCounts, projects } from './q';
import ModuleBar from './ModuleBar';

// DCC çerçevesi: Aconex modül menüsü + proje seçici. Tablolar kurulmadıysa kurulum adımını gösterir.
export default async function DccLayout({ children }: { children: React.ReactNode }) {
  const s = createClient();
  const { error } = await s.from('dc_orgs').select('id', { count: 'exact', head: true });
  if (error) {
    const missing = /does not exist|schema cache|PGRST205|42P01/i.test(`${error.code} ${error.message}`);
    return (
      <div className="p-10">
        <p className="kicker">DCC kurulumu</p>
        <h1 className="mt-2 text-xl font-semibold">{missing ? 'DCC tabloları veritabanında yok.' : 'DCC tabloları okunamadı.'}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          {missing ? 'Supabase › SQL Editor’de supabase/migrations/0022_dcc.sql ve 0027_dcc_aconex.sql dosyalarını sırayla çalıştırın, sonra bu sayfayı yenileyin.' : 'Veritabanı bir hata döndürdü. Ayrıntı aşağıda; yöneticiye iletin.'}
        </p>
        <pre className="mt-4 max-w-2xl whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-[12px] text-muted">{error.code} · {error.message}</pre>
      </div>
    );
  }
  const { user } = await requireActive();
  const [{ org }, pj, cnt, sd] = await Promise.all([
    myOrg(s, user.id),
    projects(s),
    myCounts(s, user.id),
    s.from('vdr_items').select('id, submission_status, dc_sd_packages!inner(supplied_by, owner_org, status)').in('submission_status', ['submission_required', 'submitted']).eq('dc_sd_packages.status', 'active').limit(2000),
  ]);
  const sdMine = (sd.data ?? []).filter((x: any) => (x.submission_status === 'submission_required' && x.dc_sd_packages?.supplied_by === org.id) || (x.submission_status === 'submitted' && x.dc_sd_packages?.owner_org === org.id)).length;
  const cur = curProject();
  return (
    <div>
      <ModuleBar projects={pj} project={pj.some((p) => p.id === cur) ? cur : ''} home={org.is_home}
        counts={{ mail: cnt.outstanding, wf: cnt.tasks, sd: sdMine, tasks: cnt.outstanding + cnt.tasks + sdMine }} />
      {children}
    </div>
  );
}
