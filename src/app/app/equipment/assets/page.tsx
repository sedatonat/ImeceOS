import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { Tractor } from 'lucide-react';
import { Pill as KPill, Ring } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { GROUPS, OWNERSHIP, STATUS, addDays, isIdle, num, pct, pill, rateLabel, rates, today, utilization } from '@/lib/equipment';
import { Empty, Head, NotInstalled, Pill, lookups } from '../ui';
import { fetchAll } from '@/lib/fetch-all';

export const dynamic = 'force-dynamic';

type SP = { all?: string; s?: string; o?: string; g?: string; p?: string; f?: string; q?: string; ok?: string; err?: string };

export default async function Assets(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [as, cp, us] = await Promise.all([
    supabase.from('eq_assets').select('*').order('code'),
    supabase.from('eq_asset_compliance').select('*'),
    fetchAll(() => supabase.from('eq_usage').select('asset_id, work_date, work_hours, standby_hours, breakdown_hours').gte('work_date', addDays(today(), -30))),
  ]);
  const comp = Object.fromEntries((cp.data ?? []).map((c: any) => [c.asset_id, c]));
  const by: Record<string, any[]> = {};
  for (const u of us.data ?? []) (by[u.asset_id] ??= []).push(u);
  const q = (sp.q ?? '').toLocaleLowerCase('tr');
  const all = (as.data ?? []).filter((a: any) => sp.s === 'DISPOSED' || a.status !== 'DISPOSED');
  const rows = all.filter((a: any) =>
    (!sp.s || a.status === sp.s) && (!sp.o || a.ownership === sp.o) && (!sp.g || L.cls[a.class_code]?.grp === sp.g) && (!sp.p || a.project_id === sp.p) &&
    (sp.f !== 'locked' || comp[a.id]?.locked) && (sp.f !== 'idle' || (a.status === 'ASSIGNED' && isIdle(by[a.id] ?? []))) &&
    (!q || [a.code, a.name, a.make, a.model, a.serial_no, a.plate].join(' ').toLocaleLowerCase('tr').includes(q)));
  const cards = (sp as any).v === 'kart';
  const CHIP = (on: boolean) => `rounded-full px-2.5 py-1 text-[12px] transition ${on ? 'bg-ink font-medium text-canvas' : 'bg-surface-2 text-muted hover:text-ink'}`;
  const qs = (k: keyof SP, v?: string) => { const o: Record<string, string> = {}; for (const [kk, vv] of Object.entries(sp)) if (vv && !['ok', 'err'].includes(kk)) o[kk] = vv; if (v) o[k] = v; else delete o[k]; return '?' + new URLSearchParams(o).toString(); };

  return (
    <div className="min-w-0">
      <Head kicker={tx('fleet')} title={tx('Equipment list')} sub={tx('Owned, rented and subcontractor equipment in one list. Locked equipment (documents missing / expired or last inspection failed) cannot be dispatched.')}>
        <Link href="/app/equipment/assets/new" className="btn-gold">{tx('New equipment')}</Link>
      </Head>
      <div className="space-y-3 p-4 sm:p-6">
        <form className="flex flex-wrap items-end gap-2">
          <label className="block w-64"><span className="label">{tx('Search')}</span><input name="q" defaultValue={sp.q} className="input" placeholder={tx('code, name, make, serial, plate')} /></label>
          {(['s', 'o', 'g', 'p', 'f'] as const).map((k) => sp[k] && <input key={k} type="hidden" name={k} value={sp[k]} />)}
          <button className="btn-ghost">{tx('Filter')}</button>
          {Object.keys(sp).some((k) => !['ok', 'err'].includes(k)) && <Link href="/app/equipment/assets" className="text-[12px] text-gold">{tx('Clear filter')}</Link>}
        </form>
        <div className="card divide-y divide-border/60 text-[12px]">
          {([
            [tx('Group'), Object.entries(GROUPS).map(([k, l]) => ({ h: qs('g', sp.g === k ? undefined : k), on: sp.g === k, l }))],
            [tx('Status'), Object.entries(STATUS).map(([k, x]) => ({ h: qs('s', sp.s === k ? undefined : k), on: sp.s === k, l: x.l }))],
            [tx('Ownership'), Object.entries(OWNERSHIP).map(([k, l]) => ({ h: qs('o', sp.o === k ? undefined : k), on: sp.o === k, l }))],
            [tx('Warning'), [{ h: qs('f', sp.f === 'locked' ? undefined : 'locked'), on: sp.f === 'locked', l: tx('Locked') }, { h: qs('f', sp.f === 'idle' ? undefined : 'idle'), on: sp.f === 'idle', l: tx('Idle (7 days)') }]],
            [tx('Project'), L.projects.map((p: any) => ({ h: qs('p', sp.p === p.id ? undefined : p.id), on: sp.p === p.id, l: p.job_no }))],
          ] as [string, { h: string; on: boolean; l: string }[]][]).map(([t, xs]) => (
            <div key={t} className="flex items-center gap-3 px-3 py-2"><span className="w-16 shrink-0 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{t}</span>
              <div className="flex gap-1.5 overflow-x-auto">{xs.map((x) => <Link key={x.l} href={x.h} scroll={false} className={CHIP(x.on)}>{x.l}</Link>)}</div></div>))}
        </div>
        <div className="flex items-center gap-2"><p className="text-[12px] text-muted">{tx('{n} equipment items', { n: rows.length })}</p><span className="seg ms-auto hidden sm:inline-flex"><Link href={qs('v' as any, undefined)} className={cards ? '' : 'on'}>{tx('Table')}</Link><Link href={qs('v' as any, 'kart')} className={cards ? 'on' : ''}>{tx('Cards')}</Link></span></div>
        {rows.length ? (
          <>
          <div className={`grid gap-3 sm:grid-cols-2 2xl:grid-cols-3 ${cards ? '' : 'sm:hidden'}`}>{firstRows(rows, sp).map((a: any) => {
            const c = comp[a.id], u = utilization(by[a.id] ?? [], L.cls[a.class_code]?.shift_hours ?? 10), tool = L.cls[a.class_code]?.grp === 'TOOL';
            return (
              <Link key={a.id} href={`/app/equipment/assets/${a.code}`} className={`card block p-4 transition hover:-translate-y-0.5 hover:border-layer/60 ${c?.locked ? 'border-danger/50' : ''}`}>
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted"><Tractor size={22} /></span>
                  <div className="min-w-0 flex-1"><p className="code text-gold">{a.code}</p><p className="truncate text-[14px] font-medium">{a.name}</p><p className="truncate text-[11px] text-muted">{[a.make, a.model, a.year].filter(Boolean).join(' ')}{a.plate ? ` · ${a.plate}` : ''}</p></div>
                  {!tool && <Ring value={(u.util ?? 0) * 100} size={42} tone={(u.util ?? 1) < 0.35 ? 'warn' : 'ok'} />}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5"><Pill p={pill(STATUS as any, a.status) as any} />
                  {c?.locked ? <KPill tone="danger">{tx('Locked')}</KPill> : c?.expiring ? <KPill tone="warn">{tx('{n} documents expiring', { n: c.expiring })}</KPill> : <KPill tone="ok">{tx('OK')}</KPill>}
                  <span className="chip">{OWNERSHIP[a.ownership]}</span></div>
                <p className="mt-2 truncate text-[12px] text-muted">{a.project_id ? `${L.pj[a.project_id]?.job_no} · ${L.pj[a.project_id]?.name ?? ''}` : a.yard ?? tx('In the warehouse')}{a.hour_meter !== null ? ` · ${num(a.hour_meter)} ${tx('h')}` : ''}</p>
              </Link>);
          })}</div>
          <div className={`card overflow-x-auto ${cards ? 'hidden' : 'hidden sm:block'}`}>
            <table className="w-full min-w-[1100px] text-[12px]">
              <thead className="bg-surface-2 text-start text-muted"><tr>{[tx('Code'), tx('Item name'), tx('Class'), tx('Ownership'), tx('Status'), tx('Project · location'), tx('Meter'), tx('Usage 30 d'), tx('Compliance'), tx('Internal rent')].map((h, i) => <th key={h} className={`px-3 py-2 font-medium ${[6, 7, 9].includes(i) ? 'text-end' : ''}`}>{h}</th>)}</tr></thead>
              <tbody>{firstRows(rows, sp).map((a: any) => {
                const c = comp[a.id], u = utilization(by[a.id] ?? [], L.cls[a.class_code]?.shift_hours ?? 10), r = rates(a, L.cls[a.class_code]);
                return (
                  <tr key={a.id} className="border-t border-border/70 hover:bg-surface-2/50">
                    <td className="px-3 py-2 font-mono"><Link href={`/app/equipment/assets/${a.code}`} className="text-gold">{a.code}</Link></td>
                    <td className="px-3 py-2">{a.name}<div className="text-muted">{[a.make, a.model, a.year].filter(Boolean).join(' ')}{a.plate ? ` · ${a.plate}` : ''}</div></td>
                    <td className="px-3 py-2">{L.cls[a.class_code]?.name}</td>
                    <td className="px-3 py-2">{OWNERSHIP[a.ownership]}{a.vendor_id && <div className="text-muted">{L.vn[a.vendor_id]}</div>}</td>
                    <td className="px-3 py-2"><Pill p={pill(STATUS as any, a.status) as any} /></td>
                    <td className="px-3 py-2">{a.project_id ? L.pj[a.project_id]?.job_no : a.yard ?? '—'}{a.location && <div className="text-muted">{a.location}</div>}</td>
                    <td className="text-end px-3 py-2">{a.hour_meter !== null ? `${num(a.hour_meter)} ${tx('h')}` : '—'}{a.odometer ? <div className="text-muted">{num(a.odometer)} km</div> : null}</td>
                    <td className="text-end px-3 py-2">{L.cls[a.class_code]?.grp === 'TOOL' ? '—' : <span className={(u.util ?? 1) < 0.35 && a.status === 'ASSIGNED' ? 'text-warn' : ''}>{pct(u.util)}</span>}</td>
                    <td className="px-3 py-2">{c?.locked ? <span className="pill border-danger/60 text-danger">{tx('Locked')}</span> : c?.expiring ? <span className="pill border-warn/60 text-warn">{tx('{n} documents expiring', { n: c.expiring })}</span> : <span className="pill border-ok/50 text-ok">{tx('OK')}</span>}</td>
                    <td className="text-end px-3 py-2 whitespace-nowrap">{rateLabel(r)}</td>
                  </tr>);
              })}</tbody>
            </table>
          </div>
          <MoreRows of={rows.length} /></>) : <Empty t={tx('No equipment matches the filter.')} />}
      </div>
    </div>
  );
}
