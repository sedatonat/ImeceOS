'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import Sidebar, { type SApp, type SGroup } from './Sidebar';
import { appOfPath } from '@/lib/apps';
import CommandPalette from './CommandPalette';
import PageTabs from './PageTabs';
import { tx } from '@/lib/tx';
import { LiquidIntro } from './Liquid';
import { WhatsNewNotice, WhatsNewDialog } from './WhatsNew';

/** Module colour (#rrggbb) → "r g b" for a CSS variable (Board 48 · layer colour). */
const rgb = (hex?: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? ''); if (!m) return undefined; const n = parseInt(m[1], 16); return `${n >> 16} ${(n >> 8) & 255} ${n & 255}`; };

// Management boards (/app/management) belong to no module: they have their own menu, not the last visited module's.
const boardApp = (): SApp => ({ key: 'yonetim', name: tx('Management'), icon: 'LayoutDashboard', tone: '#d3b374', home: '/app/management' });
const boardMenu = (): SGroup[] => [{ items: [
  { href: '/app/management', key: 'P', label: tx('Projects board'), icon: 'LayoutDashboard' },
  { href: '/app/projects', label: tx('Project list'), icon: 'FolderKanban' },
  { href: '/app/overview', label: tx('Management overview'), icon: 'BarChart3' },
  { href: '/app/approvals', label: tx('Approvals'), icon: 'Stamp' },
  { href: '/app/alerts', key: 'U', label: tx('Alert centre'), icon: 'BellRing' },
] }];

// Organisation chart: app and organisation name top left; the menu mirrors the levels of the chart.
const orgMenu = (): SGroup[] => [
  { title: tx('Organisation structure'), items: [
    { href: '/app/organization?sec=duzey-firma', label: tx('Company'), icon: 'Building2' },
    { href: '/app/organization?sec=duzey-grup', label: tx('Groups'), icon: 'Layers' },
    { href: '/app/organization?sec=duzey-proje', label: tx('Projects'), icon: 'FolderKanban' },
    { href: '/app/organization?sec=duzey-departman', label: tx('Departments'), icon: 'Network' },
  ] },
  { title: tx('Common'), items: [
    { href: '/app?modul=1', label: tx('Modules'), icon: 'LayoutGrid' },
    { href: '/app/alerts', key: 'U', label: tx('Alert centre'), icon: 'BellRing' },
  ] },
];

/**
 * Shell (client): decides which module menu to show from the address bar.
 * In Next.js a layout is not redrawn on page changes; if the server decided,
 * going from /app (module picker) into a module would leave the layout without a menu. Hence it lives here.
 */
export default function ShellFrame({
  menus, stars, apps, all, user, isAdmin, pending, notif, msg, decide, lang, version, last: initialLast, banner, children, orgName, intro,
}: {
  intro?: boolean; // play the liquid opening (once in a while, not on every page load)
  orgName?: string;
  menus: Record<string, SGroup[]>;
  stars: string[]; // own shortcuts, on top of every menu
  apps: SApp[]; // shown in the module switcher (enabled for the company and permitted)
  all: SApp[]; // all modules (the menu of whichever module the address falls into)
  user: { name: string; role: string };
  isAdmin: boolean;
  pending?: number | null;
  notif?: number | null;
  msg?: number | null;
  decide?: number | null;
  lang: string;
  version: string;
  last?: string | null;
  banner: React.ReactNode;
  children: React.ReactNode;
}) {
  const path = usePathname() ?? '';
  const [last, setLast] = useState<string | null>(initialLast ?? null);
  const home = path === '/app' || path === '/app/';
  const board = path === '/app/management' || path.startsWith('/app/management/');
  // Admin and account pages are reached from the account card and belong to no module: they show the organisation menu.
  const org = path === '/app/organization' || path === '/app/account' || path === '/admin' || path.startsWith('/admin/');
  // A page listed in the organisation or board menu (Alert centre, Notifications…) keeps that menu
  // instead of jumping to the module that also lists it. Remembered for reloads.
  // The module picker (/app) is reached from the organisation menu, so it keeps that menu rather than the last module's.
  const own = org || home ? 'org' : board ? 'yonetim' : null;
  const [ctx, setCtx] = useState<string | null>(null);
  const listed = (menu: SGroup[]) => menu.some((g) => g.items.some((it) => { const h = it.href.split('?')[0]; return h !== '/app' && (path === h || path.startsWith(h + '/')); }));
  const kept = own ?? (ctx === 'org' && listed(orgMenu()) ? 'org' : ctx === 'yonetim' && listed(boardMenu()) ? 'yonetim' : null);
  useEffect(() => {
    const next = own ?? sessionStorage.getItem('ctx');
    if (next && (own || listed(next === 'org' ? orgMenu() : boardMenu()))) { sessionStorage.setItem('ctx', next); setCtx(next); }
    else { sessionStorage.removeItem('ctx'); setCtx(null); }
  }, [path]);
  const found = kept ? undefined : appOfPath(path, last);
  const app: SApp | undefined = kept === 'org' ? { key: 'org', name: orgName || tx('Organisation structure'), icon: 'Network', tone: '#d3b374', home: '/app/organization', brand: true } : kept === 'yonetim' ? boardApp() : all.find((a) => a.key === found?.key) ?? apps.find((a) => a.key === last) ?? apps[0] ?? all[0];
  // On other pages outside any module the last visited module's menu stays (from the cookie).
  useEffect(() => { if (!initialLast) { const c = document.cookie.match(/(?:^|; )app=([^;]+)/)?.[1]; if (c) setLast(c); } }, [initialLast]);
  useEffect(() => { if (!home && found) setLast(found.key); }, [home, found?.key]);

  const menu = kept === 'org' ? orgMenu() : kept === 'yonetim' ? boardMenu() : menus[app.key] ?? [];

  return (
    <div className="flex min-h-screen flex-col md:flex-row" style={{ ['--layer' as any]: rgb(app.tone) }}>
      <Sidebar groups={menu} menus={menus} stars={stars} app={app} apps={apps} user={user} isAdmin={isAdmin} pending={pending} notif={notif} msg={msg} decide={decide} lang={lang} version={version} />
      <main className="pafta min-w-0 flex-1 pb-20 md:pb-0">{banner}<WhatsNewNotice /><PageTabs groups={menu} />{children}</main>
      {intro && <LiquidIntro />}
      <WhatsNewDialog />
      <CommandPalette menus={menus} apps={apps} />
    </div>
  );
}
