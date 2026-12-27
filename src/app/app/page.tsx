import Link from 'next/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import Lobby, { SHORTCUTS } from '@/components/Lobby';
import { Suspense } from 'react';
import { alertCenter } from '@/lib/alerts';
import { cookies } from 'next/headers';
import { requireActive, displayName } from '@/lib/session';
import { APPS, APP_GROUPS, appByKey, orgApps } from '@/lib/apps-server';
import { isLead } from '@/lib/apps';
import { loadEff, modOfPath, PMODS } from '@/lib/perms';
import { SDot } from '@/components/ui';
import Today from '@/components/Today';
import FirstSteps, { loadFirstSteps } from '@/components/FirstSteps';
import { Truck, Warehouse, ShoppingCart, KanbanSquare, HardHat, ShieldAlert, Tractor, Wallet, FolderOpen, BarChart3, Database, Settings, ArrowRight, Workflow } from 'lucide-react';
import { tx } from '@/lib/tx';

const IC: Record<string, any> = { Truck, Warehouse, ShoppingCart, KanbanSquare, HardHat, ShieldAlert, Tractor, Wallet, FolderOpen, BarChart3, Database, Workflow };

/** Module selection: first screen after sign-in. Modules enabled for the company and visible to the user; the last used one is highlighted. */
export default async function Launcher(props: { searchParams?: Promise<{ modul?: string }> }) {
  const searchParams = await props.searchParams;
  // At sign-in everyone sees the organization chart; module selection is reached with ?modul=1.
  // The administrator of a new company starts here, with the list of what to do first.
  const { supabase, user, profile } = await requireActive();
  const first = await loadFirstSteps(supabase);
  if (!searchParams?.modul) redirect(first ? '/app?modul=1' : '/app/organization');
  const [org, eff] = await Promise.all([orgApps(supabase), loadEff(supabase, user.id, profile.role)]);
  const hidden = eff.restricted ? PMODS.filter((m) => !eff.mod(m.key).view).map((m) => m.key) : [];
  const can = (a: (typeof APPS)[number]) => a.groups({}).some((g) => g.items.some((it) => { const m = modOfPath(it.href.split('?')[0]); return !m || !hidden.includes(m.key); }));
  const list = APPS.filter((a) => org.includes(a.key) && can(a));
  const off = APPS.filter((a) => !org.includes(a.key));
  const last = appByKey((await cookies()).get('app')?.value); const lastOk = last && list.includes(last) ? last : undefined;
  const h = new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', hour: 'numeric', hour12: false });
  const hi = +h < 12 ? tx('Good morning') : +h < 18 ? tx('Good afternoon') : tx('Good evening');
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <p className="kicker">{tx('Today')} · {fmtDate(new Date())}</p>
      <h1 className="mt-1 text-[26px] font-semibold">{hi}, {displayName(profile).split(' ')[0]}.</h1>
      <p className="mt-1 text-sm text-muted">{tx('First what is waiting for you, modules below.')}</p>
      {first && <FirstSteps d={first} admin={profile.role === 'admin'} />}
      <Suspense fallback={<div className="mt-6 h-[74px] animate-pulse rounded-2xl bg-surface-2/60" />}><Today /></Suspense>
      <Suspense fallback={<div className="mt-6 h-[74px] animate-pulse rounded-2xl bg-surface-2/60" />}><Waiting allowed={list.map((a) => a.key)} /></Suspense>
      <div className="mt-6"><Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface-2/60" />}><Lobby shortcuts={SHORTCUTS.filter(([href]) => { const m = modOfPath(href); return !m || !hidden.includes(m.key); })} /></Suspense></div>
      {lastOk && last && (
        <Link href={last.home} className="mt-6 flex items-center gap-3 rounded-2xl border border-gold/50 bg-surface px-5 py-4 shadow-sm hover:border-gold">
          <span className="flex h-10 w-10 items-center justify-center pressed rounded-full" style={{ color: 'rgb(var(--c-gold-soft))' }}>{(() => { const C = IC[last.icon] ?? Database; return <C size={20} />; })()}</span>
          <span className="flex-1"><span className="block text-[12px] text-muted">{tx('Continue where you left off')}</span><span className="block text-lg font-semibold">{last.group && !isLead(last) ? `${APP_GROUPS[last.group]?.name} · ` : ''}{last.name}</span></span>
          <ArrowRight size={18} className="text-gold" />
        </Link>)}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((a) => { const C = IC[a.icon] ?? Database; return (
          <Link key={a.key} href={a.home} className="group relative overflow-hidden rounded-2xl border border-border bg-surface p-5 transition hover:-translate-y-0.5 hover:border-layer/60">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center pressed rounded-full" style={{ color: 'rgb(var(--c-gold-soft))' }}><C size={22} /></span>
              <span className="min-w-0 flex-1"><span className="block text-lg font-semibold leading-tight">{a.name}</span>{a.group && !isLead(a) && <span lang="en" className="block font-mono text-[10px] uppercase tracking-[0.16em] text-muted">{APP_GROUPS[a.group]?.name}</span>}</span>
              <span className="self-start rounded border border-border px-1.5 font-mono text-[10px] text-muted" title={tx('Layer code')}>{a.short}</span>
            </div>
            <p className="mt-3 text-sm text-muted">{a.desc}</p>
            <p className="mt-3 text-[12px] text-gold opacity-0 transition group-hover:opacity-100">{tx('Open module →')}</p>
          </Link>); })}
        {profile.role === 'admin' && (
          <Link href="/admin" className="rounded-2xl border border-dashed border-border p-5 hover:border-layer/60">
            <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl border border-border"><Settings size={22} /></span><span className="text-lg font-semibold">Admin</span></div>
            <p className="mt-3 text-sm text-muted">{tx('Users, roles and permissions, modules enabled for the company.')}</p>
          </Link>)}
      </div>
      {!list.length && <p className="mt-6 text-sm text-muted">{tx('You have no visible modules. Ask your administrator for a role assignment.')}</p>}
      {profile.role === 'admin' && off.length > 0 && <p className="mt-6 text-[12px] text-muted">{tx('Disabled for the company:')} {off.map((a) => a.name).join(', ')} · <Link href="/admin/settings" className="text-gold">{tx('Settings › Modules')}</Link></p>}
    </div>
  );
}

/** At sign-in: pending work count per module (U-05). Same numbers as the alert center. */
const ALERT_APP: Record<string, string[]> = {
  procurement: ['onay-mr', 'onay-po', 'alicisiz', 'rfqsuz', 'rfq-suresi', 'vdr', 'teslim-alinmamis'], logistics: ['kapi-bekleme', 'demuraj', 'konteyner-gun'],
  wms: ['transfer', 'mrr', 'skt', 'minimum', 'uosd'], gorev: ['koord-gecik', 'koord-durgun', 'rutin-dun', 'aksiyon'], qaqc: ['ncr'], saha: ['kira'],
};
async function Waiting({ allowed }: { allowed: string[] }) {
  const { supabase } = await requireActive();
  const A = await alertCenter(supabase, Object.entries(ALERT_APP).filter(([k]) => allowed.includes(k)).flatMap(([, keys]) => keys));
  const per = Object.entries(ALERT_APP).filter(([k]) => allowed.includes(k)).map(([k, keys]) => {
    const xs = A.filter((a) => keys.includes(a.key));
    return { app: appByKey(k), n: xs.reduce((s, a) => s + a.rows.length, 0), red: xs.some((a) => a.level === 'r' && a.rows.length) };
  }).filter((x) => x.app && x.n > 0);
  if (!per.length) return null;
  return (
    <div className="mt-6 rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-center justify-between"><p className="text-[14px] font-semibold">{tx('Pending work in the company')}</p><Link href="/app/alerts" className="text-[12px] text-gold">{tx('Alert centre →')}</Link></div>
      <div className="mt-3 flex flex-wrap gap-2">{per.map((x) => (
        <Link key={x.app!.key} href={x.app!.home} className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-[13px] transition hover:border-layer/60">
          <SDot tone={x.red ? 'danger' : 'warn'} />{x.app!.name}<b className="tabular-nums">{x.n}</b></Link>))}</div>
    </div>
  );
}
