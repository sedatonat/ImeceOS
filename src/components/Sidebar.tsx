'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutDashboard, Search, ListChecks, FilePlus2, FileQuestion, ShoppingCart, List, PackagePlus, Radar, Truck, Ship, ReceiptText, Warehouse, Boxes, FileStack, AlertTriangle, ArrowLeftRight, ClipboardCheck, Gauge, Building2, PieChart, Wallet, Scale, HandCoins, Banknote, NotebookPen, Clock, Tractor, ShieldAlert, SearchCheck, HardHat, KeyRound, FolderOpen, BarChart3, Coins, Hash, Star, Database, FolderKanban, Users, Network, Map as MapIcon, Shapes, BellRing, Target, MessageSquarePlus, KanbanSquare, Repeat, UserRoundCheck, Stamp, ListTodo, Footprints, PackageCheck, Circle, ChevronsRight, ChevronsLeft, ChevronDown, Sun, Moon, Pencil, Palette, Settings, LogOut, Layers, LayoutGrid, Check, Bell, Menu, X, QrCode, Inbox, PenSquare, Send, Megaphone, FileUp, FileEdit, GitBranch, Workflow, GanttChart, BookOpen, Landmark, ListTree, CalendarCheck, FileText, CalendarDays, FileCode, Calculator, ShieldCheck } from 'lucide-react';
const I = { LayoutDashboard, Search, ListChecks, FilePlus2, FileQuestion, ShoppingCart, List, PackagePlus, Radar, Truck, Ship, ReceiptText, Warehouse, Boxes, FileStack, AlertTriangle, ArrowLeftRight, ClipboardCheck, Gauge, Building2, PieChart, Wallet, Scale, HandCoins, Banknote, NotebookPen, Clock, Tractor, ShieldAlert, SearchCheck, HardHat, KeyRound, FolderOpen, BarChart3, Coins, Hash, Star, Database, FolderKanban, Users, Network, Map: MapIcon, Shapes, BellRing, Target, MessageSquarePlus, KanbanSquare, Repeat, UserRoundCheck, Stamp, ListTodo, Footprints, PackageCheck, Circle, ChevronsRight, ChevronsLeft, ChevronDown, Sun, Moon, Pencil, Palette, Settings, LogOut, Layers, LayoutGrid, Check, Bell, Menu, X, QrCode, Inbox, PenSquare, Send, Megaphone, FileUp, FileEdit, GitBranch, Workflow, GanttChart, BookOpen, Landmark, ListTree, CalendarCheck, FileText, CalendarDays, FileCode, Calculator, ShieldCheck } as const;
import { PALETTES } from '@/lib/palettes';
import { openPalette } from './CommandPalette';
import { ADMIN_LINKS } from '@/lib/admin-links';

export type SItem = { href: string; key?: string; label: string; count?: number | null; icon?: string; exact?: boolean };
export type SGroup = { title?: string; items: SItem[]; fold?: boolean };

const Ico = ({ n }: { n?: string }) => { const C = (n && (I as any)[n]) || Circle; return <C size={15} strokeWidth={1.7} className="shrink-0 opacity-90" />; };
const up = (k: string) => k.toLocaleUpperCase('tr-TR');
const setCookie = (k: string, v: string) => { document.cookie = `${k}=${v}; path=/; max-age=31536000; samesite=lax`; };

export type SApp = { key: string; name: string; icon: string; tone: string; home: string; group?: string; brand?: boolean };

export default function Sidebar({ groups, app, apps, user, isAdmin, pending, lang, version, notif }: { groups: SGroup[]; app: SApp; apps: SApp[]; user: { name: string; role: string }; isAdmin: boolean; pending?: number | null; lang: string; version: string; notif?: number | null }) {
  const path = usePathname();
  const router = useRouter();
  const sec = useSearchParams().get('sec');
  const [open, setOpen] = useState(true);
  const [mob, setMob] = useState(false); // telefon: menü çekmecesi
  const [shut, setShut] = useState<string[]>([]); // modül değiştiricide kapatılan üst başlıklar
  useEffect(() => setMob(false), [path]);
  const [q, setQ] = useState('');
  const [pal, setPal] = useState<string | null>(null);
  const [menu, setMenu] = useState<'pal' | 'set' | null>(null);
  const [sw, setSw] = useState(false);
  const [adm, setAdm] = useState(false); // hesap adının altındaki yönetim menüsü
  useEffect(() => setAdm(path.startsWith('/admin') || path.startsWith('/kurulus')), [path]);
  const swRef = useRef<HTMLDivElement>(null);
  // Son girilen modül hatırlanır (ortak sayfalarda menü onda kalır; modül ekranında “devam et”).
  useEffect(() => { if (app.key !== 'yonetim' && app.key !== 'org') setCookie('app', app.key); setSw(false); }, [app.key]);
  useEffect(() => {
    if (!sw) return;
    const close = (e: PointerEvent) => { if (swRef.current && !swRef.current.contains(e.target as Node)) setSw(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [sw]);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const search = useRef<HTMLInputElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  // Kartela / ayarlar açıkken dışarıya tıklayınca kapanır
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => { if (foot.current && !foot.current.contains(e.target as Node)) setMenu(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menu]);

  useEffect(() => {
    try { setOpen(localStorage.getItem('sb3') !== '0'); setClosed(JSON.parse(localStorage.getItem('sbg') || '{}')); } catch {}
    setPal(document.documentElement.getAttribute('data-palette') || 'classic');
  }, []);
  const keys = useMemo(() => { const m = new Map<string, string>(); groups.forEach((g) => g.items.forEach((it) => it.key && m.set(up(it.key), it.href))); return m; }, [groups]);

  // Tek tuş kısayolları (harf → sayfa, / → menü). WCAG 2.1.4: yazı alanında çalışmaz, Ayarlar'dan kapatılır.
  // Tarayıcının Ctrl/⌘+F araması gasp edilmez; sayfa araması ⌘K / Ctrl+K komut paletindedir.
  const [keysOn, setKeysOn] = useState(true);
  useEffect(() => { try { setKeysOn(localStorage.getItem('kbd1') !== '0'); } catch {} }, []);
  const setKeys = (on: boolean) => { setKeysOn(on); try { localStorage.setItem('kbd1', on ? '1' : '0'); } catch {} };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (typing || e.metaKey || e.ctrlKey || e.altKey) { if (e.key === 'Escape' && t === search.current) { setQ(''); search.current?.blur(); } return; }
      if (e.key === 'Escape') { setMenu(null); return; }
      if (!keysOn) return;
      if (e.key === '/') { e.preventDefault(); toggle(); return; }
      const href = keys.get(up(e.key));
      if (href) { e.preventDefault(); router.push(href); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const toggle = () => setOpen((o) => { try { localStorage.setItem('sb3', o ? '0' : '1'); } catch {} return !o; });
  const fold = (t: string) => setClosed((c) => { const n = { ...c, [t]: !c[t] }; try { localStorage.setItem('sbg', JSON.stringify(n)); } catch {} return n; });
  const choose = (p: string) => { document.documentElement.setAttribute('data-palette', p); setCookie('pal', p); setPal(p); };
  // Etkin satır: adrese uyan en uzun bağlantı (ör. /app/talepler/yeni'de yalnız "Yeni talep" yanar, "MR ara" yanmaz).
  const hit = (it: SItem) => { const h = it.href.split('?')[0]; return it.exact ? path === h : path === h || path.startsWith(h + '/'); };
  const best = groups.flatMap((g) => g.items).filter(hit).sort((a, b) => b.href.split('?')[0].length - a.href.split('?')[0].length)[0];
  // Organizasyon menüsü: aynı adres, seçili düzey ?sec ile ayrılır.
  const level = !sec ? 'firma' : sec.startsWith('duzey-') ? sec.slice(6) : sec === 'f' ? 'firma' : sec.startsWith('g:') ? 'grup' : sec.includes(':') ? 'departman' : 'proje';
  const active = (it: SItem) => (it.href.includes('?sec=') ? path === '/app/organizasyon' && it.href.endsWith(`duzey-${level}`) : !!best && it.href === best.href);
  const ql = q.trim().toLocaleLowerCase('tr-TR');

  // Telefon (<768): üstte ince çubuk — modül adı, QR, bildirim, menü. Menü çekmece olarak açılır.
  // Telefon (<768): üstte modül adı, altta başparmak menüsü (Pinterest saha uygulamaları: 16 ekranın 12'sinde alt sekme çubuğu).
  const tab = (on: boolean) => `flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${on ? 'text-gold' : 'text-muted'}`;
  const bar = (
    <>
    <div className="sticky top-0 z-40 flex items-center gap-2 border-b border-border bg-side px-4 py-2.5 md:hidden">
      <Link href={app.home} className="min-w-0 flex-1"><span className="block font-mono text-[9px] tracking-[0.18em] text-muted">ImeceOS</span><span className="block truncate text-[15px] font-semibold">{app.name}</span></Link>
    </div>
    <nav aria-label="Hızlı menü" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-side pb-[env(safe-area-inset-bottom)] md:hidden">
      <Link href={app.home} className={tab(path === app.home)}><I.LayoutDashboard size={20} />Ana sayfa</Link>
      <Link href="/app/saha/ncr/tara" className={tab(path.startsWith('/app/saha/ncr/tara'))}><I.QrCode size={20} />QR tara</Link>
      <Link href="/app/bildirimler" className={`relative ${tab(path.startsWith('/app/bildirimler'))}`}><I.Bell size={20} />Bildirimler{notif ? <span className="absolute left-1/2 top-1.5 ml-1.5 min-w-[18px] rounded-full bg-gold px-1 text-center text-[11px] font-bold text-on-gold">{notif}</span> : null}</Link>
      <button onClick={() => setMob(true)} className={tab(mob)}><I.Menu size={20} />Menü</button>
    </nav>
    </>
  );
  const bell = (
    <Link href="/app/bildirimler" title="Bildirimler" aria-label={`Bildirimler${notif ? ` (${notif} okunmamış)` : ''}`} className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border ${path.startsWith('/app/bildirimler') ? 'text-gold' : 'text-muted hover:text-ink'}`}><I.Bell size={14} />{notif ? <span className="absolute -right-1.5 -top-1.5 min-w-[16px] rounded-full bg-gold px-1 text-center text-[10px] font-bold leading-4 text-on-gold">{notif}</span> : null}</Link>
  );

  if (!open && !mob) return (
    <>{bar}
    <aside className="sticky top-0 hidden h-screen w-9 shrink-0 flex-col items-center gap-2 border-r border-border bg-side pt-3 md:flex">
      <button onClick={toggle} title="Menüyü aç (/)" aria-label="Menüyü aç" className="flex h-6 w-6 items-center justify-center rounded border border-border text-muted hover:text-ink"><I.ChevronsRight size={13} /></button>
      <kbd className="flex h-6 w-6 items-center justify-center rounded border border-border font-mono text-[11px] text-muted">/</kbd>
      {bell}
      <span className="mt-2 text-[9px] font-semibold uppercase tracking-[0.3em] text-muted [writing-mode:vertical-rl]">Menü</span>
    </aside></>
  );

  return (
    <>{bar}
    <aside className={`${mob ? 'fixed inset-0 z-50 flex' : 'hidden'} w-full shrink-0 flex-col bg-side md:sticky md:top-0 md:flex md:h-screen md:w-max md:min-w-60 md:border-r md:border-border`}>
      <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-3">
        <Link href="/app/organizasyon" className="flex min-w-0 flex-1 items-center gap-2 px-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={28} height={28} className="shrink-0 rounded-md" />
          <span className="whitespace-nowrap font-mono text-[17px] font-semibold tracking-[0.12em] text-gold">ImeceOS</span>
        </Link>
        <button onClick={toggle} title="Menüyü kapat (/)" className="hidden items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-muted hover:text-ink md:flex"><I.ChevronsLeft size={12} /><span className="font-mono text-[11px]">/</span></button>
        <button onClick={() => setMob(false)} aria-label="Menüyü kapat" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border md:hidden"><I.X size={18} /></button>
      </div>
      <div className="px-3 pb-1">
        <label className="flex items-center gap-2 rounded-lg border border-border bg-canvas px-2 py-1.5 text-muted focus-within:border-gold/70">
          <I.Search size={14} />
          <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Menüde ara" aria-label="Menüde ara" className="w-full bg-transparent text-[13px] text-ink outline-none" />
        </label>
        <button onClick={() => { setMob(false); openPalette(); }} className="mt-1.5 flex w-full items-center gap-2 rounded-md px-2 py-1 text-[12px] text-muted hover:bg-surface-2 hover:text-ink"><I.LayoutGrid size={13} /><span className="flex-1 text-start">Sayfa ya da kayıt no ara</span><kbd className="rounded border border-border px-1 font-mono text-[10px]">⌘K</kbd></button>
      </div>
      <div ref={swRef} className="relative px-3 pb-1 pt-1.5">
        <button onClick={() => setSw(!sw)} title="Modül değiştir" className="flex w-full min-w-0 items-center gap-2 rounded-lg border border-border bg-surface px-2 py-1.5 text-left hover:border-gold/60">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md" style={{ background: app.tone, color: '#111' }}><Ico n={app.icon} /></span>
          <span className="min-w-0 flex-1"><span lang="en" className="block whitespace-nowrap font-mono text-[9px] uppercase tracking-[0.18em] text-muted">{app.group ?? (app.brand ? 'Organizasyon' : 'Modül')}</span><span className="block max-w-[11rem] truncate text-[13px] font-semibold leading-tight">{app.name}</span></span>
          <I.ChevronDown size={13} className={`shrink-0 text-muted transition ${sw ? 'rotate-180' : ''}`} />
        </button>
        {sw && (
          <div className="absolute left-3 right-3 top-full z-30 mt-1 max-h-[60vh] overflow-y-auto rounded-xl border border-border bg-surface p-1.5 shadow-2xl">
            <Link href="/app" onMouseEnter={() => router.prefetch('/app')} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-surface-2 ${path === '/app' ? 'bg-surface-2 text-gold' : ''}`}>
              <span className="flex h-5 w-5 items-center justify-center rounded border border-border text-muted"><I.LayoutGrid size={13} /></span>
              <span className="flex-1 whitespace-nowrap">Ana sayfa</span><span className="text-[11px] text-muted">tüm modüller</span>
            </Link>
            <div className="my-1.5 border-t border-border" />
            <p className="px-2 pb-1 pt-1 text-[10px] uppercase tracking-[0.16em] text-muted">Modüller</p>
            {apps.map((a, i) => {
              const head = a.group && apps[i - 1]?.group !== a.group;
              const hide = !!a.group && shut.includes(a.group);
              const row = (
                <Link key={a.key} href={a.home} onMouseEnter={() => router.prefetch(a.home)} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-surface-2 ${a.group ? 'ml-4' : ''} ${a.key === app.key ? 'bg-surface-2 text-gold' : ''}`}>
                  <span className="flex h-5 w-5 items-center justify-center rounded" style={{ background: a.tone, color: '#111' }}><Ico n={a.icon} /></span>
                  <span className="flex-1 whitespace-nowrap">{a.name}</span>{a.key === app.key && <I.Check size={13} />}
                </Link>);
              return (
                <div key={a.key}>
                  {head && (
                    <button onClick={() => setShut(shut.includes(a.group!) ? shut.filter((g) => g !== a.group) : [...shut, a.group!])} aria-expanded={!hide} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] font-semibold hover:bg-surface-2">
                      <I.ChevronDown size={13} className={`text-muted transition ${hide ? '-rotate-90' : ''}`} />
                      <span className="flex-1 whitespace-nowrap">{a.group}</span>
                    </button>)}
                  {!hide && row}
                </div>);
            })}
          </div>)}
      </div>
      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3 pb-3 [scrollbar-gutter:stable]">
        {groups.map((g, gi) => {
          const items = ql ? g.items.filter((it) => it.label.toLocaleLowerCase('tr-TR').includes(ql)) : g.items;
          if (!items.length) return null;
          const shut = !ql && g.title && (closed[g.title] ?? !!g.fold);
          return (
            <div key={gi} className="mt-2.5">
              {g.title && <button onClick={() => fold(g.title!)} className="flex w-full items-center gap-1 px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted hover:text-ink">
                <I.ChevronDown size={11} className={`transition ${shut ? '-rotate-90' : ''}`} />{g.title}</button>}
              {!shut && items.map((it) => {
                const a = active(it);
                return (
                  <Link key={it.href} href={it.href} className={`mb-0.5 flex items-center gap-2 rounded-lg px-2 py-[5px] text-[13.5px] transition ${a ? 'bg-gold text-on-gold' : 'text-ink/90 hover:bg-surface'}`}>
                    <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border text-[10px] font-medium ${a ? 'border-on-gold/40 text-on-gold' : 'border-border text-muted'}`}>{it.key ?? ''}</span>
                    <Ico n={it.icon} />
                    <span className="flex-1 whitespace-nowrap">{it.label}</span>
                    {it.count ? <span className={`rounded-full border px-1.5 text-[10px] ${a ? 'border-on-gold/40' : 'border-border text-muted'}`}>{it.count.toLocaleString('tr-TR')}</span> : null}
                  </Link>);
              })}
            </div>);
        })}
      </nav>
      <div ref={foot} className="relative border-t border-border p-3">
        {menu === 'pal' && (
          <div className="absolute bottom-full left-2 right-2 mb-1 max-h-[70vh] space-y-1.5 overflow-y-auto rounded-2xl border border-border bg-surface p-2 shadow-2xl">
            {PALETTES.map((p) => (
              <div key={p.key} className={`flex items-center rounded-full p-0.5 ${pal === p.key || pal === p.key + 'Light' ? 'ring-2 ring-ink' : ''}`} style={{ background: `linear-gradient(90deg, ${p.a}, ${p.b})` }}>
                <span className="flex-1 pl-3 text-[13px] font-semibold text-black/80">{p.name}</span>
                <span className="flex rounded-full bg-black/25 p-0.5">
                  <button onClick={() => choose(p.key + 'Light')} title="Açık" className={`flex h-6 w-7 items-center justify-center rounded-full ${pal === p.key + 'Light' ? 'bg-white text-black' : 'text-white'}`}><I.Sun size={13} /></button>
                  <button onClick={() => choose(p.key)} title="Koyu" className={`flex h-6 w-7 items-center justify-center rounded-full ${pal === p.key ? 'bg-white text-black' : 'text-white'}`}><I.Moon size={13} /></button>
                </span>
              </div>))}
          </div>)}
        {menu === 'set' && (
          <div className="absolute bottom-full left-2 right-2 mb-1 space-y-2 rounded-2xl border border-border bg-surface p-3 text-[12px] shadow-2xl">
            <p className="kicker">Dil</p>
            <div className="flex gap-1"><a href="/api/lang?l=tr" className={`rounded px-2 py-0.5 ${lang === 'tr' ? 'bg-gold text-on-gold' : 'text-muted hover:text-ink'}`}>Türkçe</a><a href="/api/lang?l=en" className={`rounded px-2 py-0.5 ${lang === 'en' ? 'bg-gold text-on-gold' : 'text-muted hover:text-ink'}`}>English</a></div>
            <p className="kicker pt-1">Kısayollar</p>
            <label className="flex items-center gap-2"><input type="checkbox" checked={keysOn} onChange={(e) => setKeys(e.target.checked)} className="h-4 w-4 accent-gold" />Tek tuş kısayolları</label>
            <p className="text-muted">{keysOn ? 'Harf: menüdeki sayfaya git · / menüyü aç-kapa · ' : 'Tek tuş kısayolları kapalı · '}⌘K / Ctrl+K sayfa ya da kayıt no ara · Esc kapat. Yazı alanındayken tek tuşlar çalışmaz.</p>
            <Link href="/app/hesap" className="block text-gold">Rollerim ve vekâletler →</Link>
          </div>)}
        {isAdmin ? (
          <>
            <button type="button" onClick={() => setAdm(!adm)} aria-expanded={adm} className={`block w-full rounded-lg px-3 py-2 text-start ${adm ? 'bg-surface-2' : 'bg-surface hover:bg-surface-2'}`}>
              <span className="flex items-center gap-2"><span className="flex-1 truncate text-[13px] font-semibold">{user.name}</span>{pending ? <span className="rounded-full bg-gold px-1.5 text-[10px] text-on-gold">{pending}</span> : null}<I.ChevronDown size={13} className={`shrink-0 text-muted transition ${adm ? 'rotate-180' : ''}`} /></span>
              <span className="block text-[11px] text-gold">{user.role}</span>
            </button>
            {adm && (
              <ul aria-label="Yönetim" className="mt-1 max-h-[40vh] overflow-y-auto rounded-lg border border-border p-1">
                {ADMIN_LINKS.map(([h, l]) => (
                  <li key={h}><Link href={h} className={`flex items-center justify-between gap-2 rounded px-2 py-1 text-[13px] hover:bg-surface ${(h === '/admin' ? path === h : path.startsWith(h)) ? 'text-gold' : ''}`}><span>{l}</span>{h === '/admin/onaylar' && pending ? <span className="rounded-full bg-gold px-1.5 text-[10px] text-on-gold">{pending}</span> : null}</Link></li>))}
              </ul>)}
          </>
        ) : (
          <Link href="/app/hesap" title="Hesabım" className="block rounded-lg bg-surface px-3 py-2 hover:bg-surface-2">
            <p className="truncate text-[13px] font-semibold">{user.name}</p>
            <p className="text-[11px] text-gold">{user.role}</p>
          </Link>
        )}
        <div className="mt-2 grid grid-cols-5 gap-1 rounded-lg border border-border p-1">
          <Link href="/app/bildirimler" title="Bildirimler" aria-label={`Bildirimler${notif ? ` (${notif} okunmamış)` : ''}`} className={`relative flex h-7 items-center justify-center rounded hover:bg-surface hover:text-ink ${path.startsWith('/app/bildirimler') ? 'text-gold' : 'text-muted'}`}><I.Bell size={14} />{notif ? <span className="absolute -right-0.5 -top-1 min-w-[16px] rounded-full bg-gold px-1 text-center text-[10px] font-bold leading-4 text-on-gold">{notif}</span> : null}</Link>
          <Link href="/app/hesap" title="Profil" className="flex h-7 items-center justify-center rounded text-muted hover:bg-surface hover:text-ink"><I.Pencil size={14} /></Link>
          <button onClick={() => setMenu(menu === 'pal' ? null : 'pal')} title="Kartela" className={`flex h-7 items-center justify-center rounded hover:bg-surface hover:text-ink ${menu === 'pal' ? 'text-gold' : 'text-muted'}`}><I.Palette size={14} /></button>
          <button onClick={() => setMenu(menu === 'set' ? null : 'set')} title="Ayarlar" className={`flex h-7 items-center justify-center rounded hover:bg-surface hover:text-ink ${menu === 'set' ? 'text-gold' : 'text-muted'}`}><I.Settings size={14} /></button>
          <form action="/auth/signout" method="post" className="contents"><button title="Çıkış" className="flex h-7 items-center justify-center rounded text-muted hover:bg-surface hover:text-danger"><I.LogOut size={14} /></button></form>
        </div>
        <p className="mt-2 text-center text-[10px] text-muted/70">{version}</p>
      </div>
    </aside></>
  );
}
