'use client';
import { clearPhone } from '@/lib/phone-store';
import { clearHalves } from './HalfForms';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, CreditCard, BookOpenCheck, GraduationCap, Combine, Droplets, Fuel, Undo2, FileCheck2, FileSpreadsheet, Percent, PhoneCall, HeartHandshake, Vote, PlaneTakeoff, MapPinned, Handshake, Factory, Construction, Fence, GitCompareArrows, Container, ScrollText, UsersRound, FileSignature, Tag, BedDouble, UtensilsCrossed, Bus, UserSearch, Flame, FlaskConical, FolderCheck, ScanSearch, Wrench, Power, Smartphone, CalendarRange, HelpCircle, PencilRuler, Gavel, FileBadge, MessageSquareQuote, CalendarClock, LayoutDashboard, Search, ListChecks, FilePlus2, FileQuestion, ShoppingCart, List, PackagePlus, Radar, Truck, Ship, ReceiptText, Warehouse, Boxes, FileStack, AlertTriangle, ArrowLeftRight, ClipboardCheck, Gauge, Building2, PieChart, Wallet, Scale, HandCoins, Banknote, NotebookPen, Clock, Tractor, ShieldAlert, SearchCheck, HardHat, KeyRound, FolderOpen, BarChart3, Coins, Hash, Star, Database, FolderKanban, Users, Network, Map as MapIcon, Shapes, BellRing, Target, MessageSquarePlus, KanbanSquare, Repeat, UserRoundCheck, Stamp, ListTodo, Footprints, PackageCheck, Circle, ChevronsRight, ChevronsLeft, ChevronDown, Pencil, Palette, Settings, LogOut, Layers, LayoutGrid, Check, Bell, Menu, X, QrCode, Inbox, PenSquare, Send, Megaphone, FileUp, FileEdit, GitBranch, Workflow, GanttChart, BookOpen, Landmark, ListTree, CalendarCheck, FileText, CalendarDays, FileCode, Calculator, ShieldCheck, MessageCircle } from 'lucide-react';
import Logo from './Logo';
import { LiquidPill } from './Liquid';
const I = { ArrowDownToLine, CreditCard, BookOpenCheck, GraduationCap, Combine, Droplets, Fuel, Undo2, FileCheck2, FileSpreadsheet, Percent, PhoneCall, HeartHandshake, Vote, PlaneTakeoff, MapPinned, Handshake, Factory, Construction, Fence, GitCompareArrows, Container, ScrollText, UsersRound, FileSignature, Tag, BedDouble, UtensilsCrossed, Bus, UserSearch, Flame, FlaskConical, FolderCheck, ScanSearch, Wrench, Power, Smartphone, CalendarRange, HelpCircle, PencilRuler, Gavel, FileBadge, MessageSquareQuote, CalendarClock, LayoutDashboard, Search, ListChecks, FilePlus2, FileQuestion, ShoppingCart, List, PackagePlus, Radar, Truck, Ship, ReceiptText, Warehouse, Boxes, FileStack, AlertTriangle, ArrowLeftRight, ClipboardCheck, Gauge, Building2, PieChart, Wallet, Scale, HandCoins, Banknote, NotebookPen, Clock, Tractor, ShieldAlert, SearchCheck, HardHat, KeyRound, FolderOpen, BarChart3, Coins, Hash, Star, Database, FolderKanban, Users, Network, Map: MapIcon, Shapes, BellRing, Target, MessageSquarePlus, KanbanSquare, Repeat, UserRoundCheck, Stamp, ListTodo, Footprints, PackageCheck, Circle, ChevronsRight, ChevronsLeft, ChevronDown, Pencil, Palette, Settings, LogOut, Layers, LayoutGrid, Check, Bell, Menu, X, QrCode, Inbox, PenSquare, Send, Megaphone, FileUp, FileEdit, GitBranch, Workflow, GanttChart, BookOpen, Landmark, ListTree, CalendarCheck, FileText, CalendarDays, FileCode, Calculator, ShieldCheck, MessageCircle } as const;
import { openPalette } from './CommandPalette';
import { openWhatsNew } from './WhatsNew';
import { foldMenu, litLine, menuLines, starLines } from '@/lib/menu-lines';
import { tx, uiLocale } from '@/lib/tx';
import ThemeButton from './ThemeButton';

export type SItem = { href: string; key?: string; label: string; count?: number | null; icon?: string; exact?: boolean; /** href of the page that holds this one as a tab */ in?: string; /** shorter name on the tab */ tab?: string; /** only for the search */ find?: boolean; /** waits under "Other pages" */ more?: boolean };
export type SGroup = { title?: string; items: SItem[]; fold?: boolean };

const Ico = ({ n, s = 15 }: { n?: string; s?: number }) => { const C = (n && (I as any)[n]) || Circle; return <C size={s} strokeWidth={1.7} className="shrink-0 opacity-90" />; };
const up = (k: string) => k.toLocaleUpperCase('tr-TR'); // key matching: menu shortcuts include Turkish letters
const setCookie = (k: string, v: string) => { document.cookie = `${k}=${v}; path=/; max-age=31536000; samesite=lax`; };

export type SApp = { key: string; name: string; icon: string; tone: string; home: string; group?: string; lead?: boolean; brand?: boolean };

// "Jane Doe" → "JD" (upper-cased with Turkish rules, for Turkish names)
const initials = (name: string) => {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return (w.length > 1 ? [w[0], w[w.length - 1]] : w).map((x) => Array.from(x)[0] ?? '').join('').toLocaleUpperCase('tr-TR');
};

/* Small raised tile at the bottom of the menu; the open page's tile is tangerine. */
const tile = (on: boolean) => `relief-sm relative grid min-w-0 content-center justify-items-center gap-1 rounded-xl px-1 py-2.5 text-[12px] font-semibold !no-underline ${on ? 'bg-gold text-on-gold' : 'bg-surface text-gold hover:brightness-110'}`;
const tileCount = (on: boolean) => `absolute left-1/2 top-1 ms-1 rounded-full px-1.5 text-[11px] font-bold ${on ? 'bg-canvas text-ink' : 'bg-gold text-on-gold'}`;

const DECIDE = '/app/approvals';

export default function Sidebar({ groups: given, menus, stars: kept, app, apps, user, isAdmin, pending, lang, version, notif, msg, decide }: { groups: SGroup[]; menus: Record<string, SGroup[]>; stars: string[]; app: SApp; apps: SApp[]; user: { name: string; role: string }; isAdmin: boolean; pending?: number | null; lang: string; version: string; notif?: number | null; msg?: number | null; decide?: number | null }) {
  const path = usePathname();
  // What waits for my decision has a line of its own above the menu, and only while there is something; then it does not stand in the menu a second time.
  const groups = useMemo(() => (decide ? given.map((g) => ({ ...g, items: g.items.filter((it) => it.href !== DECIDE) })) : given), [given, decide]), inDecide = path === DECIDE;
  const router = useRouter();
  const sec = useSearchParams().get('sec');
  const [open, setOpen] = useState(true);
  const [mob, setMob] = useState(false); // phone: menu drawer
  const [shut, setShut] = useState<string[]>([]); // group headings collapsed in the module switcher
  useEffect(() => setMob(false), [path]);
  const [q, setQ] = useState('');
  const loc = uiLocale();
  const [menu, setMenu] = useState<'set' | null>(null);
  const [sw, setSw] = useState(false);
  const swRef = useRef<HTMLDivElement>(null);
  // The last visited module is remembered (shared pages keep its menu; the module picker offers “continue”).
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
  // The palette / settings popover closes on an outside click
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => { if (foot.current && !foot.current.contains(e.target as Node)) setMenu(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menu]);

  useEffect(() => {
    try { setOpen(localStorage.getItem('sb3') !== '0'); setClosed(JSON.parse(localStorage.getItem('sbg') || '{}')); } catch {}
  }, []);
  const keys = useMemo(() => { const m = new Map<string, string>(); groups.forEach((g) => g.items.forEach((it) => it.key && m.set(up(it.key), it.href))); return m; }, [groups]);

  // Single-key shortcuts (letter → page, / → menu). WCAG 2.1.4: inactive in text fields, can be turned off in Settings.
  // The browser's Ctrl/⌘+F search is not hijacked; page search is in the ⌘K / Ctrl+K command palette.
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
  // Active row: the longest link matching the address (e.g. on /app/requisitions/new only "New MR" lights up, not "Find MR"); a tab lights its main page.
  const best = litLine(groups, path);
  // The menu: own shortcuts, the lines used most, and the rest folded away. Task Management keeps its own order (starred and recent spaces).
  const [stars, setStars] = useState(kept);
  const [more, setMore] = useState(false);
  const mine = useMemo(() => starLines(menus, stars).filter((it) => !decide || it.href !== DECIDE), [menus, stars, decide]);
  const { open: lines, rest } = useMemo(() => { const l = menuLines(groups); return app.key === 'gorev' ? { open: l, rest: [] } : foldMenu(l, mine.map((it) => it.href)); }, [groups, mine, app.key]);
  // The lit line is never below the edge of the list.
  const list = useRef<HTMLElement>(null);
  useEffect(() => { const e = list.current?.querySelector<HTMLElement>('.rail-on'), box = list.current; if (e && box) { const y = e.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom; if (y > -8) box.scrollTop += y + 48; } }, [path, open]);
  const inRest = !!best && rest.some((it) => it.href === best.href);
  const star = async (it: SItem) => {
    const was = stars, on = !was.includes(it.href);
    setStars(on ? [...was, it.href] : was.filter((h) => h !== it.href));
    const r = await fetch('/api/menu-star', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ href: it.href, on }) }).catch(() => null);
    if (!r?.ok) setStars(was);
  };
  // Organisation menu: same address, the selected level is told apart by ?sec.
  const level = !sec ? 'firma' : sec.startsWith('duzey-') ? sec.slice(6) : sec === 'f' ? 'firma' : sec.startsWith('g:') ? 'grup' : sec.includes(':') ? 'departman' : 'proje';
  const active = (it: SItem) => (it.href.includes('?sec=') ? path === '/app/organization' && it.href.endsWith(`duzey-${level}`) : !!best && it.href === best.href);
  const ql = q.trim().toLocaleLowerCase(loc);

  // Phone (<768): thin bar on top — module name, QR, notifications, menu. The menu opens as a drawer.
  // Phone (<768): module name on top, thumb menu at the bottom (field apps on Pinterest: 12 of 16 screens use a bottom tab bar).
  const tab = (on: boolean) => `flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${on ? 'text-gold' : 'text-muted'}`;
  const bar = (
    <>
    <div lang={lang} className="side-rail sticky top-0 z-40 flex items-center gap-2 border-b border-border bg-side px-4 py-2.5 md:hidden">
      <Link href={app.home} className="min-w-0 flex-1"><span className="block font-mono text-[9px] tracking-[0.18em] text-muted">İmeceOS</span><span className="block truncate text-[15px] font-semibold">{app.name}</span></Link>
    </div>
    <nav lang={lang} aria-label={tx('Quick menu')} className="side-rail fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-side pb-[env(safe-area-inset-bottom)] md:hidden">
      <Link href={app.home} className={tab(path === app.home)}><I.LayoutDashboard size={20} />{tx('Home')}</Link>
      <Link href="/app/messages" className={`relative ${tab(path.startsWith('/app/messages'))}`}><I.MessageCircle size={20} />{tx('Messages')}{msg ? <span className="absolute left-1/2 top-1.5 ml-1.5 min-w-[18px] rounded-full bg-gold px-1 text-center text-[11px] font-bold text-on-gold">{msg > 99 ? '99+' : msg}</span> : null}</Link>
      <Link href="/app/site/ncr/scan" className={tab(path.startsWith('/app/site/ncr/scan'))}><I.QrCode size={20} />{tx('Scan QR')}</Link>
      <Link href="/app/notifications" className={`relative ${tab(path.startsWith('/app/notifications'))}`}><I.Bell size={20} />{tx('Notifications')}{notif ? <span className="absolute left-1/2 top-1.5 ml-1.5 min-w-[18px] rounded-full bg-gold px-1 text-center text-[11px] font-bold text-on-gold">{notif}</span> : null}</Link>
      <button onClick={() => setMob(true)} className={tab(mob)}><I.Menu size={20} />{tx('Menu')}</button>
    </nav>
    </>
  );
  const bell = (
    <Link href="/app/notifications" title={tx('Notifications')} aria-label={notif ? tx('Notifications ({n} unread)', { n: notif }) : tx('Notifications')} className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border ${path.startsWith('/app/notifications') ? 'text-gold' : 'text-muted hover:text-ink'}`}><I.Bell size={14} />{notif ? <span className="absolute -right-1.5 -top-1.5 min-w-[16px] rounded-full bg-gold px-1 text-center text-[10px] font-bold leading-4 text-on-gold">{notif}</span> : null}</Link>
  );

  // Messenger: fixed in every menu, whichever module is open.
  const chat = (
    <Link href="/app/messages" title={tx('Messages')} aria-label={msg ? tx('Messages ({n} unread)', { n: msg }) : tx('Messages')} className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border ${path.startsWith('/app/messages') ? 'text-gold' : 'text-muted hover:text-ink'}`}><I.MessageCircle size={14} />{msg ? <span className="absolute -right-1.5 -top-1.5 min-w-[16px] rounded-full bg-gold px-1 text-center text-[10px] font-bold leading-4 text-on-gold">{msg > 99 ? '99+' : msg}</span> : null}</Link>
  );

  // My to-dos and Task Management: fixed above the messenger, for those who may open the module.
  const tasks = apps.find((a) => a.key === 'gorev'), inTodos = path === '/app/tasks/my', inTasks = !inTodos && (path === '/app/tasks' || path.startsWith('/app/tasks/'));

  const head = 'flex w-full items-center gap-1 px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted';
  const row = (it: SItem) => {
    const a = active(it), on = stars.includes(it.href);
    return (
      <div key={it.href} className={`group/line mb-0.5 flex items-center rounded-lg transition ${a ? 'rail-on bg-gold font-semibold text-on-gold' : 'text-ink/90 hover:bg-surface-2/70'}`}>
        <Link href={it.href} aria-current={a ? 'page' : undefined} title={it.key ? `${tx('Shortcut')}: ${it.key}` : undefined} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1.5 ps-3 text-[13px] !no-underline">
          <Ico n={it.icon} s={18} />
          <span className="flex-1 whitespace-nowrap pe-1">{it.label}</span>
          {it.count ? <span className={`rounded-full border px-1.5 text-[10px] ${a ? 'border-on-gold/40' : 'border-border text-muted'}`}>{it.count.toLocaleString(uiLocale())}</span> : null}
        </Link>
        <button type="button" onClick={() => star(it)} aria-pressed={on} title={on ? tx('Remove from my shortcuts') : tx('Add to my shortcuts')} aria-label={`${on ? tx('Remove from my shortcuts') : tx('Add to my shortcuts')}: ${it.label}`}
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${on || a ? '' : 'text-muted md:opacity-0 md:focus-visible:opacity-100 md:group-hover/line:opacity-100 [@media(pointer:coarse)]:!opacity-100'}`}><I.Star size={14} fill={on ? 'currentColor' : 'none'} /></button>
      </div>);
  };

  // A collapsed menu stays in place: logo, page icons, bell. Only the top button opens and closes it.
  if (!open && !mob) return (
    <>{bar}
    <aside lang={lang} className="side-rail relief sticky top-4 m-4 me-0 hidden h-[calc(100vh-2rem)] w-16 shrink-0 flex-col items-center gap-2 rounded-3xl bg-side py-4 md:flex">
      <Link href={app.home} title={app.name} aria-label={app.name}>
        <Logo size={28} className="shrink-0 text-ink" />
      </Link>
      <button type="button" onClick={toggle} title={tx('Open menu') + (keysOn ? ' (/)' : '')} aria-label={tx('Open menu')} aria-keyshortcuts={keysOn ? '/' : undefined} className="flex flex-col items-center gap-1 rounded-md border border-border px-1 py-1.5 text-muted hover:text-ink">
        <I.ChevronsRight size={13} />
        {keysOn && <kbd aria-hidden className="rounded border border-border px-1 font-mono text-[10px] leading-4">/</kbd>}
        <span aria-hidden className="font-mono text-[9px] uppercase tracking-[0.18em] [writing-mode:vertical-rl]">{tx('Menu')}</span>
      </button>
      <nav className="relative flex w-full flex-1 flex-col items-center gap-1 overflow-y-auto py-2">
        <LiquidPill target=".rail-on" />
        {[...mine, ...lines.flatMap((g) => g.items), ...rest.filter(active)].map((it) => (
          <Link key={it.href} href={it.href} title={it.label} aria-label={it.label} className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${active(it) ? 'rail-on bg-gold text-on-gold' : 'text-ink/90 hover:bg-surface-2/70'}`}><Ico n={it.icon} /></Link>))}
      </nav>
      {!!decide && <Link href={DECIDE} title={tx('Waiting for my decision')} aria-label={`${tx('Waiting for my decision')}: ${decide}`} aria-current={inDecide ? 'page' : undefined} className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border ${inDecide ? 'text-gold' : 'text-muted hover:text-ink'}`}><I.Stamp size={14} /><span aria-hidden className="absolute -end-1.5 -top-1.5 rounded-full bg-gold px-1 text-[10px] font-bold leading-4 text-on-gold">{decide > 99 ? '99+' : decide}</span></Link>}
      {tasks && <Link href="/app/tasks/my" title={tx('My to-dos')} aria-label={tx('My to-dos')} aria-current={inTodos ? 'page' : undefined} className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border ${inTodos ? 'text-gold' : 'text-muted hover:text-ink'}`}><I.ListChecks size={14} /></Link>}
      {tasks && <Link href={tasks.home} title={tasks.name} aria-label={tasks.name} aria-current={inTasks ? 'page' : undefined} className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border ${inTasks ? 'text-gold' : 'text-muted hover:text-ink'}`}><Ico n={tasks.icon} s={14} /></Link>}
      {chat}
      {bell}
    </aside></>
  );

  return (
    <>{bar}
    <aside lang={lang} className={`${mob ? 'fixed inset-0 z-50 flex' : 'hidden'} side-rail relief w-full shrink-0 flex-col bg-side md:sticky md:top-4 md:m-4 md:me-0 md:flex md:h-[calc(100vh-2rem)] md:w-max md:min-w-60 md:rounded-3xl`}>
      <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-4">
        <Link href="/app/organization" className="flex min-w-0 flex-1 items-center gap-2 px-1">
          <Logo size={28} className="shrink-0 -translate-y-[2px] text-ink" />
          <span className="head-font whitespace-nowrap text-[23px] leading-none text-gold">İmece<span className="text-[#f05c1c]">OS</span></span>
        </Link>
        <button onClick={toggle} title={tx('Collapse menu') + (keysOn ? ' (/)' : '')} aria-label={tx('Collapse menu')} aria-keyshortcuts={keysOn ? '/' : undefined} className="hidden items-center gap-1.5 rounded-md border border-border px-1.5 py-0.5 text-muted hover:text-ink md:flex"><I.ChevronsLeft size={12} />{keysOn && <kbd aria-hidden className="rounded border border-border px-1 font-mono text-[10px] leading-4">/</kbd>}</button>
        <button onClick={() => setMob(false)} aria-label={tx('Close menu')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border md:hidden"><I.X size={18} /></button>
      </div>
      <div className="px-3 pb-1">
        <label className="flex items-center gap-2 rounded-lg border border-border bg-canvas px-2 py-1.5 text-muted focus-within:border-gold/70">
          <I.Search size={14} />
          <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Search menu')} aria-label={tx('Search menu')} className="w-full bg-transparent text-[13px] text-ink outline-none" />
        </label>
        <button onClick={() => { setMob(false); openPalette(); }} className="mt-1.5 flex w-full items-center gap-2 rounded-md px-2 py-1 text-[12px] text-muted hover:bg-surface-2 hover:text-ink"><I.LayoutGrid size={13} /><span className="flex-1 text-start">{tx('Find page or record no')}</span><kbd className="rounded border border-border px-1 font-mono text-[10px]">⌘K</kbd></button>
      </div>
      <div ref={swRef} className="relative px-3 pb-1 pt-1.5">
        <button onClick={() => setSw(!sw)} title={tx('Switch module')} className="flex w-full min-w-0 items-center gap-2 rounded-lg border border-border bg-surface px-2 py-1.5 text-left hover:border-gold/60">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md" style={{ color: 'rgb(var(--c-gold-soft))' }}><Ico n={app.icon} /></span>
          <span className="min-w-0 flex-1"><span lang="en" className="block whitespace-nowrap font-mono text-[9px] uppercase tracking-[0.18em] text-muted">{app.group ?? app.brand ? tx('Organisation structure') : tx('Module')}</span><span className="block max-w-[11rem] truncate text-[13px] font-semibold leading-tight">{app.name}</span></span>
          <I.ChevronDown size={13} className={`shrink-0 text-muted transition ${sw ? 'rotate-180' : ''}`} />
        </button>
        {sw && (
          <div className="absolute left-3 right-3 top-full z-30 mt-1 max-h-[60vh] overflow-y-auto rounded-xl border border-border bg-surface p-1.5 shadow-2xl">
            <Link href="/app" className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-surface-2 ${path === '/app' ? 'bg-surface-2 text-gold' : ''}`}>
              <span className="flex h-5 w-5 items-center justify-center rounded border border-border text-muted"><I.LayoutGrid size={13} /></span>
              <span className="flex-1 whitespace-nowrap">{tx('Home')}</span><span className="text-[11px] text-muted">{tx('all modules')}</span>
            </Link>
            <div className="my-1.5 border-t border-border" />
            <p className="px-2 pb-1 pt-1 text-[10px] uppercase tracking-[0.16em] text-muted">{tx('Modules')}</p>
            {apps.map((a, i) => {
              const head = a.group && apps[i - 1]?.group !== a.group;
              const hide = !!a.group && shut.includes(a.group);
              const row = (
                <Link key={a.key} href={a.home} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-surface-2 ${a.group ? 'ml-4' : ''} ${a.key === app.key ? 'bg-surface-2 text-gold' : ''}`}>
                  <span className="flex h-5 w-5 items-center justify-center rounded" style={{ color: 'rgb(var(--c-gold-soft))' }}><Ico n={a.icon} /></span>
                  <span className="flex-1 whitespace-nowrap">{a.name}</span>{a.key === app.key && <I.Check size={13} />}
                </Link>);
              return (
                <div key={a.key}>
                  {head && (
                    <div className={`flex items-center rounded-lg text-[13px] font-semibold hover:bg-surface-2 ${a.lead && a.key === app.key ? 'bg-surface-2 text-gold' : ''}`}>
                      <button onClick={() => setShut(shut.includes(a.group!) ? shut.filter((g) => g !== a.group) : [...shut, a.group!])} aria-expanded={!hide} aria-label={a.group} className={`flex items-center gap-2 py-1.5 ps-2 ${a.lead ? '' : 'flex-1 pe-2 text-left'}`}>
                        <I.ChevronDown size={13} className={`text-muted transition ${hide ? '-rotate-90' : ''}`} />
                        {!a.lead && <span className="flex-1 whitespace-nowrap">{a.group}</span>}
                      </button>
                      {a.lead && <Link href={a.home} className="flex flex-1 items-center gap-2 whitespace-nowrap px-2 py-1.5"><span className="flex-1">{a.name}</span>{a.key === app.key && <I.Check size={13} />}</Link>}
                    </div>)}
                  {!hide && !a.lead && row}
                </div>);
            })}
          </div>)}
      </div>
      <nav ref={list} className="relative flex-1 overflow-y-auto overflow-x-hidden px-3 pb-3 [scrollbar-gutter:stable]">
        <LiquidPill target=".rail-on" />
        {!ql && !!decide && (
          <Link href={DECIDE} aria-current={inDecide ? 'page' : undefined} className={`relief-sm mb-1 mt-2.5 flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold !no-underline ${inDecide ? 'bg-gold text-on-gold' : 'bg-surface text-gold hover:brightness-110'}`}>
            <I.Stamp size={16} aria-hidden="true" /><span className="flex-1">{tx('Waiting for my decision')}</span><span className={`rounded-full px-1.5 text-[11px] font-bold tabular-nums ${inDecide ? 'bg-canvas text-ink' : 'bg-gold text-on-gold'}`}>{decide > 999 ? '999+' : decide}</span>
          </Link>)}
        {!ql && mine.length > 0 && <div className="mt-2.5"><p className={head}>{tx('My shortcuts')}</p>{mine.map(row)}</div>}
        {(ql ? given : lines).map((g, gi) => {
          const items = ql ? g.items.filter((it) => it.label.toLocaleLowerCase(loc).includes(ql)) : g.items;
          if (!items.length) return null;
          const shut = !ql && g.title && (closed[g.title] ?? !!g.fold);
          return (
            <div key={gi} className="mt-2.5">
              {g.title && <button onClick={() => fold(g.title!)} className="flex w-full items-center gap-1 px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted hover:text-ink">
                <I.ChevronDown size={11} className={`transition ${shut ? '-rotate-90' : ''}`} />{g.title}</button>}
              {!shut && items.map(row)}
            </div>);
        })}
        {!ql && rest.length > 0 && (
          <div className="mt-3">
            <button type="button" onClick={() => setMore(!(more || inRest))} aria-expanded={more || inRest} disabled={inRest} className="relief-sm mb-1.5 flex w-full items-center gap-2 rounded-xl bg-surface px-3 py-2 text-[13px] font-semibold text-gold">
              <span className="flex-1 text-start">{tx('Other pages')}</span><span className="text-[11px] text-muted">{rest.length}</span><I.ChevronDown size={13} className={`transition ${more || inRest ? 'rotate-180' : ''}`} />
            </button>
            {(more || inRest) && rest.map(row)}
          </div>)}
      </nav>
      <div ref={foot} className="relative p-3">
        {menu === 'set' && (
          <div className="absolute bottom-full left-2 right-2 mb-1 space-y-2 rounded-2xl border border-border bg-surface p-3 text-[12px] shadow-2xl">
            <p className="kicker">{tx('Shortcuts')}</p>
            <label className="flex items-center gap-2"><input type="checkbox" checked={keysOn} onChange={(e) => setKeys(e.target.checked)} className="h-4 w-4 accent-gold" />{tx('Single-key shortcuts')}</label>
            <p className="text-muted">{`${keysOn ? tx('Letter: go to the menu page') : tx('Single-key shortcuts off')} · ${tx('⌘K / Ctrl+K find a page or record · Esc closes. Single keys are off while typing.')}`}</p>
            <Link href="/app/account" className="block text-gold">{tx('My roles and delegations')} →</Link>
          </div>)}
        {tasks && (
          <Link href="/app/tasks/my" aria-current={inTodos ? 'page' : undefined} className={`relief-sm mb-2 flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold !no-underline ${inTodos ? 'bg-gold text-on-gold' : 'bg-surface text-gold hover:brightness-110'}`}>
            <I.ListChecks size={16} aria-hidden="true" /><span className="flex-1">{tx('My to-dos')}</span>
          </Link>)}
        {tasks && (
          <Link href={tasks.home} aria-current={inTasks ? 'page' : undefined} className={`relief-sm mb-2 flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold !no-underline ${inTasks ? 'bg-gold text-on-gold' : 'bg-surface text-gold hover:brightness-110'}`}>
            <Ico n={tasks.icon} s={16} /><span className="flex-1">{tasks.name}</span>
          </Link>)}
        {/* Messenger: fixed at the bottom of the menu, whichever module is open. */}
        <Link href="/app/messages" aria-current={path.startsWith('/app/messages') ? 'page' : undefined} className={`relief-sm mb-2 flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold !no-underline ${path.startsWith('/app/messages') ? 'bg-gold text-on-gold' : 'bg-surface text-gold hover:brightness-110'}`}>
          <I.MessageCircle size={16} aria-hidden="true" /><span className="flex-1">{tx('Messages')}</span>
          {msg ? <span aria-label={tx('{n} unread', { n: msg })} className={`rounded-full px-1.5 text-[11px] font-bold ${path.startsWith('/app/messages') ? 'bg-on-gold text-gold' : 'bg-gold text-on-gold'}`}>{msg > 99 ? '99+' : msg}</span> : null}
        </Link>
        {/* Raised tiles: notifications, what's new and, for admins, management. */}
        <div className={`mb-2 grid gap-2 ${isAdmin ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <Link href="/app/notifications" aria-current={path.startsWith('/app/notifications') ? 'page' : undefined} className={tile(path.startsWith('/app/notifications'))}>
            <I.Bell size={16} aria-hidden="true" /><span className="max-w-full truncate">{tx('Notifications')}</span>
            {notif ? <span aria-label={tx('{n} unread', { n: notif })} className={tileCount(path.startsWith('/app/notifications'))}>{notif > 999 ? '999+' : notif}</span> : null}
          </Link>
          <button type="button" onClick={() => { setMob(false); openWhatsNew(); }} className={tile(false)}>
            <I.Megaphone size={16} aria-hidden="true" /><span className="max-w-full truncate">{tx("What's new")}</span>
          </button>
          {isAdmin && (
            <Link href="/admin" aria-current={path.startsWith('/admin') ? 'page' : undefined} className={tile(path.startsWith('/admin'))}>
              <I.ShieldCheck size={16} aria-hidden="true" /><span className="max-w-full truncate">{tx('Management')}</span>
              {pending ? <span className={tileCount(path.startsWith('/admin'))}>{pending}</span> : null}
            </Link>)}
        </div>
        {/* Account card. For admins the name and role open the admin pages; the initials still open "My account". */}
        <div className="relief-sm flex items-center gap-2 rounded-xl bg-surface px-3 py-2">
          <Link href="/app/account" title={tx('My account')} aria-label={tx('My account')} className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full border border-gold text-[11px] font-bold tracking-wide text-gold !no-underline hover:bg-surface/50">{initials(user.name)}</Link>
          <Link href={isAdmin ? '/admin' : '/app/account'} title={isAdmin ? tx('Management') : tx('My account')} className="min-w-0 flex-1 rounded-lg !no-underline hover:bg-surface/50">
            <span className="block truncate text-[13px] font-semibold">{user.name}</span>
            <span className="block text-[11px] text-gold">{user.role}</span>
          </Link>
        </div>
        <div className="mt-3 flex justify-between gap-1.5 px-1">
          <a href={`/api/lang?l=${lang === 'en' ? 'tr' : 'en'}`} lang={lang === 'en' ? 'tr' : 'en'} title={lang === 'en' ? 'Türkçe' : 'English'} aria-label={lang === 'en' ? 'Türkçe' : 'English'} className="relief-sm grid h-9 w-9 place-items-center rounded-lg !no-underline text-[12px] font-bold text-gold hover:bg-surface">{lang === 'en' ? 'TR' : 'EN'}</a>
          <Link href="/app/account" title={tx('Profile')} aria-label={tx('Profile')} className="relief-sm grid h-9 w-9 place-items-center rounded-lg !no-underline text-gold hover:bg-surface"><I.Pencil size={15} /></Link>
          <ThemeButton />
          <button type="button" onClick={() => setMenu(menu === 'set' ? null : 'set')} title={tx('Settings')} aria-label={tx('Settings')} className="relief-sm grid h-9 w-9 place-items-center rounded-lg !no-underline text-gold hover:bg-surface"><I.Settings size={15} /></button>
          <form action="/auth/signout" method="post" className="grid" onSubmit={() => { clearPhone(); clearHalves(); }}><button title={tx('Sign out')} aria-label={tx('Sign out')} className="relief-sm grid h-9 w-9 place-items-center rounded-lg !no-underline text-gold hover:bg-surface hover:text-danger"><I.LogOut size={15} /></button></form>
        </div>
        <p className="mt-2 text-center text-[10px] text-muted/70">{version}</p>
      </div>
    </aside></>
  );
}
