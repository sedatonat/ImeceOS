import { Suspense } from 'react';
import { cookies } from 'next/headers';
import Answers from './Answers';
import { FormKeeper } from './FormKeeper';
import HalfForms from './HalfForms';
import OrgBar from './OrgBar';
import ShellFrame from './ShellFrame';
import { Antet } from './ui';
import type { SApp, SGroup } from './Sidebar';
import { displayName, type Profile } from '@/lib/session';
import { getLang } from '@/lib/i18n';
import { tx, uiLocale } from '@/lib/tx';
import { APPS, APP_GROUPS, isLead, type Counts } from '@/lib/apps';
import { modOfPath } from '@/lib/perms';

const ver = process.env.NEXT_PUBLIC_APP_VERSION ?? '0.0.0';
const sha = (process.env.NEXT_PUBLIC_COMMIT_SHA ?? '').slice(0, 7);
const builtAt = () => process.env.NEXT_PUBLIC_BUILD_TIME
  ? new Date(process.env.NEXT_PUBLIC_BUILD_TIME).toLocaleString(uiLocale(), { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  : 'dev';

/**
 * Shell (server): prepares each module's menu (translated and filtered by permission).
 * The client (ShellFrame) decides which menu to show from the address bar,
 * so moving from the module picker into a module brings up its menu at once.
 */
export default async function Shell({
  profile,
  counts,
  children,
  hidden,
  last,
  enabled,
  orgName,
}: {
  orgName?: string;
  hidden?: string[];
  profile: Profile;
  counts: Counts;
  children: React.ReactNode;
  path?: string;
  last?: string | null;
  enabled?: string[];
}) {
  const lang = await getLang();
  const role = tx(profile.role === 'admin' ? 'Admin' : profile.role === 'manager' ? 'Manager' : 'Standard user');
  const meta = (a: (typeof APPS)[number]): SApp => ({ key: a.key, name: a.name, icon: a.icon, tone: a.tone, home: a.home, group: a.group ? APP_GROUPS[a.group]?.name : undefined, lead: isLead(a) });

  // Menu of each module: rows of modules the user may not view are hidden, and links to the front page of a module that is switched off.
  const menus: Record<string, SGroup[]> = {};
  const off = new Set(enabled ? APPS.filter((a) => !enabled.includes(a.key)).flatMap((a) => [a.home, `/app/mod/${a.key}`]) : []);
  for (const a of APPS) {
    const groups = a.groups(counts);
    menus[a.key] = hidden?.length || off.size
      ? groups.map((g) => ({ ...g, items: g.items.filter((it) => { const h = it.href.split('?')[0], m = modOfPath(h); return !off.has(h) && !(m && hidden?.includes(m.key)); }) })).filter((g) => g.items.length)
      : groups;
  }

  return (
    <ShellFrame
      menus={menus}
      stars={profile.menu_stars ?? []}
      apps={APPS.filter((a) => !enabled || enabled.includes(a.key)).map(meta)}
      all={APPS.map(meta)}
      user={{ name: displayName(profile), role }}
      isAdmin={profile.role === 'admin'}
      pending={counts.pending}
      notif={counts.notif}
      msg={counts.msg}
      decide={counts.decide}
      lang={lang}
      version={tx('Version v{v} · {built}', { v: `${ver}${sha ? `·${sha}` : ''}`, built: builtAt() })}
      last={last}
      orgName={orgName}
      intro={!(await cookies()).get('liq')}
      banner={<>{profile.read_only && <p role="status" className="border-b border-border bg-surface-2 px-4 py-1.5 text-center text-[12px] text-gold">{tx('Read-only trial account: you can see everything, but you cannot add or change data.')}</p>}{/* Answers to a save stay in sight while scrolling: below the bar of the phone (57 px), above the bars of single modules. */}<div className="sticky top-[57px] z-[35] bg-canvas md:top-0"><Suspense fallback={null}><Answers /><FormKeeper /><HalfForms user={profile.id} /></Suspense></div><Suspense fallback={null}><OrgBar /></Suspense></>}
    >
      {children}
    </ShellFrame>
  );
}

export function PageHead({ title, kicker, children, status, back, meta, cells, sub }: { title: string; kicker?: string; children?: React.ReactNode; status?: React.ReactNode; back?: { href: string; label: string }; meta?: React.ReactNode; cells?: [React.ReactNode, React.ReactNode][]; sub?: React.ReactNode }) {
  return <Antet title={tx(title)} kicker={kicker} back={back} status={status} meta={meta} cells={cells} sub={sub} actions={children} />;
}
