import { PageHead } from '@/components/Shell';
import { Section } from '@/components/ui';
import { requireOrg, appOfModule } from '@/lib/org';
import { APPS } from '@/lib/apps';
import { saveModules } from '../actions';

export default async function Modules() {
  const { supabase, orgId, orgName, can } = await requireOrg();
  const [{ data: mods }, { data: set }] = await Promise.all([
    supabase.from('modules').select('code, name_tr').eq('is_core', false),
    supabase.from('org_modules').select('module, enabled, level').eq('org_id', orgId),
  ]);
  const order = APPS.map((a) => a.key);
  const list = (mods ?? []).sort((a, b) => order.indexOf(appOfModule(a.code)) - order.indexOf(appOfModule(b.code)));
  return (
    <div>
      <PageHead title="Modüller" kicker={orgName} />
      <form action={saveModules} className="space-y-4 p-4 sm:p-6">
        <Section title="Kuruluşun kullandığı modüller" sub="Kapalı modül menüde görünmez ve sayfaları açılmaz; kayıtları silinmez" action={can.modules ? <button className="btn-gold">Kaydet</button> : undefined}>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((m) => {
              const app = APPS.find((a) => a.key === appOfModule(m.code));
              const row = (set ?? []).find((x) => x.module === m.code);
              return (
                <div key={m.code} className="rounded-lg border border-border p-3">
                  <label className="flex items-start gap-2">
                    <input type="checkbox" name="on" value={m.code} defaultChecked={!!row?.enabled} disabled={!can.modules} className="mt-1" />
                    <span><span className="flex items-center gap-2 font-medium"><span className="h-2.5 w-2.5 rounded-full" style={{ background: app?.tone }} />{m.name_tr}</span><span className="block text-[12px] text-muted">{app?.desc}</span></span>
                  </label>
                  <label className="mt-2 flex items-center gap-2 ps-6 text-[12px] text-muted">
                    <input type="checkbox" name={`detail:${m.code}`} value="on" defaultChecked={row?.level === 'detailed'} disabled={!can.modules} />Ayrıntılı kullanım (ileride)
                  </label>
                </div>);
            })}
          </div>
        </Section>
      </form>
    </div>
  );
}
