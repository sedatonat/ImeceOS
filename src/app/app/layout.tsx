import { headers, cookies } from 'next/headers';
import Shell from '@/components/Shell';
import NoDoubleSubmit from '@/components/NoDoubleSubmit';
import { requireActive } from '@/lib/session';
import { shellCounts } from '@/lib/counts';
import { shellData } from '@/lib/shell-data';
import { loadEff, modOfPath, PMODS } from '@/lib/perms';
import { APPS, appOfPath, orgApps } from '@/lib/apps-server';
import { tx } from '@/lib/tx';
import UsagePing from '@/components/UsagePing';

export const dynamic = 'force-dynamic';

async function tmSidebar(supabase: any, uid: string, admin: boolean) {
  try {
    const [st, vw, ap] = await Promise.all([
      supabase.from('tm_stars').select('kind, ref').eq('user_id', uid),
      supabase.from('tm_views').select('ref').eq('user_id', uid).eq('kind', 'space').order('at', { ascending: false }).limit(5),
      supabase.from('tm_approvals').select('id', { count: 'exact', head: true }).eq('approver_id', uid).eq('decision', 'pending'),
    ]);
    if (st.error) return undefined;
    const starKeys = (st.data ?? []).filter((x: any) => x.kind === 'space').map((x: any) => x.ref);
    const recentKeys = (vw.data ?? []).map((x: any) => x.ref);
    const fIds = (st.data ?? []).filter((x: any) => x.kind === 'filter').map((x: any) => x.ref);
    const keys = Array.from(new Set([...starKeys, ...recentKeys]));
    const [{ data: sp }, { data: fl }] = await Promise.all([
      keys.length ? supabase.from('tm_spaces').select('key, name').in('key', keys) : Promise.resolve({ data: [] }),
      fIds.length ? supabase.from('tm_filters').select('id, name').in('id', fIds) : Promise.resolve({ data: [] }),
    ]);
    const nm = (k: string) => (sp ?? []).find((x: any) => x.key === k);
    return {
      starred: starKeys.map(nm).filter(Boolean), recent: recentKeys.map(nm).filter(Boolean),
      filters: (fl ?? []) as { id: string; name: string }[], approvals: ap.count ?? 0, admin,
    };
  } catch { return undefined; }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, profile } = await requireActive();
  const path = headers().get('x-pathname') ?? '';
  const last = cookies().get('app')?.value ?? null;
  const d = await shellData(supabase);
  // "Last seen" does not need a write on every click.
  const seenLately = !!profile.last_seen_at && Date.now() - Date.parse(profile.last_seen_at) < 5 * 60_000;
  const [counts, eff, org, { data: seesPrice }, orgName, tm] = await Promise.all([
    shellCounts(supabase, profile.role === 'admin', user.id), loadEff(supabase, user.id, profile.role), orgApps(supabase),
    d ? { data: d.sees_price } : supabase.rpc('can_see_price'),
    d ? d.org?.name : supabase.rpc('current_org').then(async ({ data: id }) => id ? (await supabase.from('organizations').select('name').eq('id', id).maybeSingle()).data?.name : undefined),
    // Task Management sidebar: starred and recently visited spaces, starred filters (Jira: Spaces › Starred / Recent).
    path.startsWith('/app/tasks') || last === 'gorev' ? tmSidebar(supabase, user.id, profile.role === 'admin') : undefined,
    seenLately ? null : supabase.rpc('touch_last_seen'),
  ]);
  const hidden = eff.restricted ? PMODS.filter((m) => !eff.mod(m.key).view).map((m) => m.key) : [];
    // Modules the user can enter: enabled for the company + at least one page visible in the menu.
  const enabled = APPS.filter((a) => org.includes(a.key) && a.groups({}).some((g) => g.items.some((it) => { const m = modOfPath(it.href.split('?')[0]); return !m || !hidden.includes(m.key); }))).map((a) => a.key);
  const m = modOfPath(path);
  const app = path === '/app' ? undefined : appOfPath(path, last);
  const offApp = !!app && !org.includes(app.key) && !path.startsWith('/app/account');
  const blocked = !!m && hidden.includes(m.key) && !path.startsWith('/app/account');
  return (
    <Shell profile={profile} counts={tm ? { ...counts, tm } : counts} hidden={hidden} path={path} last={last} enabled={enabled} orgName={orgName}>
      <NoDoubleSubmit />
      <UsagePing />
      {seesPrice === false && <p className="border-b border-warn px-4 py-1.5 text-[12px] text-warn">{tx('You do not have permission to see prices and amounts: amount fields show empty or 0.')}</p>}
      {offApp || blocked ? (
        <div className="p-10">
          <p className="kicker">{tx('Permission')}</p>
          <h1 className="mt-1 text-[22px] font-semibold">{offApp ? tx('This module is not enabled for your company') : tx('You do not have access to this page')}</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">{offApp ? tx('The “{name}” module is disabled in your organization. Ask your organization admin to enable it (Organization › Modules).', { name: app!.name }) : tx('“{name}” is not included in your role. If you need access, ask your administrator to add it to your role.', { name: m!.label })}</p>
          <a href="/app" className="mt-4 inline-block text-gold">{tx('Back to module selection →')}</a>
        </div>
      ) : children}
    </Shell>
  );
}
