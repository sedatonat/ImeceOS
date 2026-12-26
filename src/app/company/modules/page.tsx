import { PageTitle } from '@/app/app/supply-chain/PageTitle';
import { requireOrg, appOfModule } from '@/lib/org';
import { APPS } from '@/lib/apps';
import { tx, localName } from '@/lib/tx';
import { saveModules } from '../actions';
import Sizes from './Sizes';

/** The modules the company uses: three ready sets by size, and each one by itself. */
export default async function Modules() {
  const { supabase, orgId, orgName, can } = await requireOrg();
  const [{ data: mods }, { data: set }] = await Promise.all([
    supabase.from('modules').select('code, name_en, name_tr, size').eq('is_core', false),
    supabase.from('org_modules').select('module, enabled').eq('org_id', orgId),
  ]);
  const order = APPS.map((a) => a.key), on = new Set((set ?? []).filter((x) => x.enabled).map((x) => x.module));
  const list = (mods ?? []).sort((a, b) => order.indexOf(appOfModule(a.code)) - order.indexOf(appOfModule(b.code)))
    .map((m) => { const app = APPS.find((a) => a.key === appOfModule(m.code)); return { code: m.code as string, size: m.size as number, name: localName(m), about: app?.desc ?? '', tone: app?.tone ?? '', on: on.has(m.code) }; });
  return (
    <div>
      <PageTitle title={tx('Modules')} sub={tx('What {name} uses. A module that is off does not show in the menu and its pages do not open; its records stay.', { name: orgName })} />
      <form action={saveModules} className="p-4 sm:p-6"><Sizes list={list} can={can.modules} /></form>
    </div>
  );
}
