import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { switchOrg } from '@/app/kurulus/actions';

/** Üst şerit: birden çok kuruluşu olana kuruluş seçici, kuruluş yöneticisine yönetim bağlantısı. */
export default async function OrgBar() {
  const s = createClient();
  const [{ data: { user } }, { data: current }] = await Promise.all([s.auth.getUser(), s.rpc('current_org')]);
  if (!user || !current) return null;
  const [{ data: mine }, { data: orgAdmin }, { data: prof }] = await Promise.all([
    s.from('org_members').select('org_id').eq('user_id', user.id).eq('status', 'active').eq('kind', 'member'),
    s.rpc('is_org_admin', { p_org: current }),
    s.from('profiles').select('role').eq('id', user.id).maybeSingle(),
  ]);
  // Kurulum yöneticisinde bağlantı sol menüde, hesap adının altında.
  const admin = !!orgAdmin && prof?.role !== 'admin';
  const ids = (mine ?? []).map((m) => m.org_id);
  if (ids.length < 2 && !admin) return null;
  const { data: orgs } = await s.from('organizations').select('id, name').in('id', ids).order('name');
  const name = (orgs ?? []).find((o) => o.id === current)?.name ?? '';
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-b border-border/60 px-4 py-1.5 text-[12px] sm:px-6">
      {(orgs ?? []).length > 1 ? (
        <form action={switchOrg} className="flex items-center gap-2">
          <span className="text-muted">Kuruluş</span>
          <select name="org" defaultValue={current} key={current} className="rounded-lg border border-border bg-canvas px-2 py-1" aria-label="Kuruluş">
            {(orgs ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <button className="rounded-lg border border-border px-2 py-1 hover:bg-surface-2">Geç</button>
        </form>
      ) : <span className="text-muted">{name}</span>}
      {admin && <Link href="/kurulus" className="text-gold hover:underline">Kuruluşu yönet →</Link>}
    </div>
  );
}
