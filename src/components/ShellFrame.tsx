'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import Sidebar, { type SApp, type SGroup } from './Sidebar';
import { appOfPath } from '@/lib/apps';
import CommandPalette from './CommandPalette';
import { tr } from '@/lib/i18n-dict';

/** Modül rengi (#rrggbb) → CSS değişkeni için "r g b" (Kurul 48 · katman rengi). */
const rgb = (hex?: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? ''); if (!m) return undefined; const n = parseInt(m[1], 16); return `${n >> 16} ${(n >> 8) & 255} ${n & 255}`; };

// Yönetim panoları (/app/management) bir modüle ait değildir: kendi menüsü vardır, son girilen modülün menüsü gösterilmez.
const BOARD: SApp = { key: 'yonetim', name: 'Yönetim', icon: 'LayoutDashboard', tone: '#d3b374', home: '/app/management' };
const BOARD_MENU: SGroup[] = [{ items: [
  { href: '/app/management', key: 'P', label: 'Projeler panosu', icon: 'LayoutDashboard' },
  { href: '/app/projects', label: 'Proje listesi', icon: 'FolderKanban' },
  { href: '/app/overview', label: 'Yönetim özeti', icon: 'BarChart3' },
  { href: '/app/alerts', key: 'U', label: 'Uyarı merkezi', icon: 'BellRing' },
  { href: '/app/notifications', label: 'Bildirimler', icon: 'BellRing' },
] }];

// Organizasyon şeması: sol üstte uygulama ve kuruluş adı; menü şemanın düzeyleriyle aynıdır.
const ORG_MENU: SGroup[] = [
  { title: 'Organizasyon', items: [
    { href: '/app/organization?sec=duzey-firma', label: 'Firma', icon: 'Building2' },
    { href: '/app/organization?sec=duzey-grup', label: 'Gruplar', icon: 'Layers' },
    { href: '/app/organization?sec=duzey-proje', label: 'Projeler', icon: 'FolderKanban' },
    { href: '/app/organization?sec=duzey-departman', label: 'Departmanlar', icon: 'Network' },
  ] },
  { title: 'Ortak', items: [
    { href: '/app?modul=1', label: 'Modüller', icon: 'LayoutGrid' },
    { href: '/app/alerts', key: 'U', label: 'Uyarı merkezi', icon: 'BellRing' },
    { href: '/app/notifications', label: 'Bildirimler', icon: 'BellRing' },
  ] },
];

/**
 * Kabuk (istemci): hangi modülün menüsünün görüneceğine adres çubuğuna bakarak karar verir.
 * Next.js'te layout sayfa geçişlerinde yeniden çizilmez; karar sunucuda verilirse
 * /app (modül seçimi) ekranından bir modüle geçince menüsüz düzen kalır. Bu yüzden burada.
 */
export default function ShellFrame({
  menus, apps, all, user, isAdmin, pending, notif, lang, version, last: initialLast, banner, children, orgName,
}: {
  orgName?: string;
  menus: Record<string, SGroup[]>;
  apps: SApp[]; // modül değiştiricide görünenler (firmada açık + yetkili)
  all: SApp[]; // tüm modüller (adres hangi modüle düşerse onun menüsü)
  user: { name: string; role: string };
  isAdmin: boolean;
  pending?: number | null;
  notif?: number | null;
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
  const org = path === '/app/organization';
  const local = (groups: SGroup[]) => groups.map((g) => ({ ...g, title: g.title && tr(g.title, lang), items: g.items.map((it) => ({ ...it, label: tr(it.label, lang) })) }));
  const found = home || board || org ? undefined : appOfPath(path, last);
  const app: SApp | undefined = org ? { key: 'org', name: orgName || tr('Organizasyon', lang), icon: 'Network', tone: '#d3b374', home: '/app/organization', brand: true } : board ? { ...BOARD, name: tr(BOARD.name, lang) } : all.find((a) => a.key === found?.key) ?? apps.find((a) => a.key === last) ?? apps[0] ?? all[0];
  // Admin gibi modül dışı sayfalarda son girilen modülün menüsü kalır (çerezden).
  useEffect(() => { if (!initialLast) { const c = document.cookie.match(/(?:^|; )app=([^;]+)/)?.[1]; if (c) setLast(c); } }, [initialLast]);
  useEffect(() => { if (!home && found) setLast(found.key); }, [home, found?.key]);

  return (
    <div className="flex min-h-screen flex-col md:flex-row" style={{ ['--layer' as any]: rgb(app.tone) }}>
      <Sidebar groups={org ? local(ORG_MENU) : board ? local(BOARD_MENU) : menus[app.key] ?? []} app={app} apps={apps} user={user} isAdmin={isAdmin} pending={pending} notif={notif} lang={lang} version={version} />
      <main className="pafta min-w-0 flex-1 pb-20 md:pb-0">{banner}{children}</main>
      <CommandPalette menus={menus} apps={apps} />
    </div>
  );
}
