import { cache } from 'react';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';

/** Module code ↔ menu key (only the warehouse differs). */
export const appOfModule = (code: string) => (code === 'warehouse' ? 'wms' : code);

/** The organisation being worked in and the user's admin rights there. Read once per request. */
export const requireOrg = cache(async () => {
  const ctx = await requireActive();
  const s = ctx.supabase;
  const { data: orgId } = await s.rpc('current_org');
  if (!orgId) redirect('/app');
  const has = async (key: string) => !!(await s.rpc('has_perm', { p_org: orgId, p_key: key })).data;
  const [org, org_, units, modules, users, usersEdit, access, accessEdit, events, orgAdmin, inst, work, exportAll] = await Promise.all([
    s.from('organizations').select('id, name').eq('id', orgId).maybeSingle(),
    has('core.org.manage'), has('core.units.manage'), has('core.modules.manage'), has('core.users.view'), has('core.users.manage'),
    has('core.access.view'), has('core.access.manage'), has('core.events.view'),
    s.rpc('is_org_admin', { p_org: orgId }), s.rpc('is_installation_admin'), has('core.work.view'), has('core.data_export.run'),
  ]);
  const can = { org: org_, units, modules, users, usersEdit, access, accessEdit, events, work, exportAll };
  const installation = !!inst.data;
  if (!installation && !Object.values(can).some(Boolean)) redirect('/app');
  return { ...ctx, orgId: orgId as string, orgName: org.data?.name ?? '', can, orgAdmin: !!orgAdmin.data, installation };
});
