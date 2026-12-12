'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import Sidebar, { type SApp, type SGroup } from './Sidebar';
import { appOfPath } from '@/lib/apps';
import CommandPalette, { openPalette } from './CommandPalette';

/** Modül rengi (#rrggbb) → CSS değişkeni için "r g b" (Kurul 48 · katman rengi). */
const rgb = (hex?: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? ''); if (!m) return undefined; const n = parseInt(m[1], 16); return `${n >> 16} ${(n >> 8) & 255} ${n & 255}`; };

// Yönetim panoları (/app/yonetim) bir modüle ait değildir: kendi menüsü vardır, son girilen modülün menüsü gösterilmez.
const BOARD: SApp = { key: 'yonetim', name: 'Yönetim', icon: 'LayoutDashboard', tone: '#d3b374', home: '/app/yonetim' };
const BOARD_MENU: SGroup[] = [{ items: [
  { href: '/app/yonetim', key: 'P', label: 'Projeler panosu', icon: 'LayoutDashboard' },
  { href: '/app/projeler', label: 'Proje listesi', icon: 'FolderKanban' },
  { href: '/app/ozet', label: 'Yönetim özeti', icon: 'BarChart3' },
  { href: '/app/uyarilar', key: 'U', label: 'Uyarı merkezi', icon: 'BellRing' },
  { href: '/app/bildirimler', label: 'Bildirimler', icon: 'BellRing' },
] }];

// Organizasyon şeması: sol üstte uygulama ve kuruluş adı; menü şemanın düzeyleriyle aynıdır.
const ORG_MENU: SGroup[] = [
  { title: 'Organizasyon', items: [
    { href: '/app/organizasyon?sec=duzey-firma', label: 'Firma', icon: 'Building2' },
    { href: '/app/organizasyon?sec=duzey-grup', label: 'Gruplar', icon: 'Layers' },
    { href: '/app/organizasyon?sec=duzey-proje', label: 'Projeler', icon: 'FolderKanban' },
    { href: '/app/organizasyon?sec=duzey-departman', label: 'Departmanlar', icon: 'Network' },
  ] },
  { title: 'Ortak', items: [
    { href: '/app?modul=1', label: 'Modüller', icon: 'LayoutGrid' },
    { href: '/app/uyarilar', key: 'U', label: 'Uyarı merkezi', icon: 'BellRing' },
    { href: '/app/bildirimler', label: 'Bildirimler', icon: 'BellRing' },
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
  const board = path === '/app/yonetim' || path.startsWith('/app/yonetim/');
  const org = path === '/app/organizasyon';
  const found = home || board || org ? undefined : appOfPath(path, last);
  const app: SApp | undefined = org ? { key: 'org', name: orgName || 'Organizasyon', icon: 'Network', tone: '#d3b374', home: '/app/organizasyon', brand: true } : board ? BOARD : all.find((a) => a.key === found?.key) ?? apps.find((a) => a.key === last) ?? apps[0] ?? all[0];
  // Admin gibi modül dışı sayfalarda son girilen modülün menüsü kalır (çerezden).
  useEffect(() => { if (!initialLast) { const c = document.cookie.match(/(?:^|; )app=([^;]+)/)?.[1]; if (c) setLast(c); } }, [initialLast]);
  useEffect(() => { if (!home && found) setLast(found.key); }, [home, found?.key]);

  // Modül seçim ekranı: menü yok, yalnız üst çubuk.
  if (home || !app) return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-canvas/90 px-4 py-2.5 backdrop-blur sm:px-6">
        <Link href="/app" className="font-mono text-[15px] tracking-[0.18em] text-gold">ImeceOS</Link>
        <span className="flex-1" />
        <button onClick={openPalette} className="btn-ghost !py-1 text-[12px]">Sayfa ara <kbd className="ms-1 font-mono text-[10px] text-muted">⌘K</kbd></button>
        <Link href="/app/hesap" className="hidden text-[13px] text-muted hover:text-ink sm:inline">{user.name} · <span className="text-gold">{user.role}</span></Link>
        <Link href="/app/bildirimler" className="btn-ghost !py-1 text-[12px]">Bildirimler{notif ? ` · ${notif}` : ''}</Link>
        {isAdmin && <Link href="/admin" className="btn-ghost !py-1 text-[12px]">Admin{pending ? ` · ${pending}` : ''}</Link>}
        <form action="/auth/signout" method="post"><button className="text-[12px] text-muted hover:text-danger">Çıkış</button></form>
      </header>
      <main className="pafta min-h-[calc(100vh-49px)] min-w-0">{banner}{children}</main>
      <CommandPalette menus={menus} apps={apps} />
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col md:flex-row" style={{ ['--layer' as any]: rgb(app.tone) }}>
      <Sidebar groups={org ? ORG_MENU : board ? BOARD_MENU : menus[app.key] ?? []} app={app} apps={apps} user={user} isAdmin={isAdmin} pending={pending} notif={notif} lang={lang} version={version} />
      <main className="pafta min-w-0 flex-1 pb-20 md:pb-0">{banner}{children}</main>
      <CommandPalette menus={menus} apps={apps} />
    </div>
  );
}
