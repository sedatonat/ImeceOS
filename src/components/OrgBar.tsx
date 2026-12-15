import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { shellData } from '@/lib/shell-data';
import { switchOrg } from '@/app/company/actions';
import { tx } from '@/lib/tx';

/** Top strip: organisation switcher for members of several, management link for organisation admins. */
export default async function OrgBar() {
  const { supabase: s, user, profile } = await requireActive();
  const d = await shellData(s); // the frame has read it already
  const current = d ? d.org_id : (await s.rpc('current_org')).data;
  if (!current) return null;
  const [{ data: mine }, { data: orgAdmin }] = d?.my_orgs ? [{ data: d.my_orgs.map((org_id) => ({ org_id })) }, { data: d.org_admin }] : await Promise.all([
    s.from('org_members').select('org_id').eq('user_id', user.id).eq('status', 'active').eq('kind', 'member'),
    s.rpc('is_org_admin', { p_org: current }),
  ]);
  // For the installation admin the link is in the side menu, under the account name.
  const admin = !!orgAdmin && profile.role !== 'admin';
  const ids = (mine ?? []).map((m) => m.org_id);
  if (ids.length < 2 && !admin) return null;
  const { data: orgs } = await s.from('organizations').select('id, name').in('id', ids).order('name');
  const name = (orgs ?? []).find((o) => o.id === current)?.name ?? '';
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-b border-border/60 px-4 py-1.5 text-[12px] sm:px-6">
      {(orgs ?? []).length > 1 ? (
        <form action={switchOrg} className="flex items-center gap-2">
          <span className="text-muted">{tx('Organisation (tenant)')}</span>
          <select name="org" defaultValue={current} key={current} className="rounded-lg border border-border bg-canvas px-2 py-1" aria-label={tx('Organisation (tenant)')}>
            {(orgs ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <button className="rounded-lg border border-border px-2 py-1 hover:bg-surface-2">{tx('Switch')}</button>
        </form>
      ) : <span className="text-muted">{name}</span>}
      {admin && <Link href="/company" className="text-gold hover:underline">{tx('Manage organisation')} →</Link>}
    </div>
  );
}
