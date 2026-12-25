import { tx } from '@/lib/tx';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { GROUPS, OWNERSHIP, PRIORITY, STATUS, WO_OPEN, addDays, isIdle, money, pct, periodLabel, periodOf, pmDue, today, utilization } from '@/lib/equipment';
import { Empty, Head, Kpi, NotInstalled, Pill, lookups, pjName } from './ui';
import { fetchAll } from '@/lib/fetch-all';
import { fmtDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** Plant & Equipment overview: fleet status, utilisation, internal charges, document lock, maintenance and requests — "what should I do today" on one screen. */
export default async function EquipmentHome() {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const t = today(), from = addDays(t, -30), per = periodOf(t);
  const [as, cp, us, wo, wd, pm, rq, rn, tc, ch, ds, dept] = await Promise.all([
    supabase.from('eq_assets').select('id, code, name, class_code, ownership, status, project_id, hour_meter, rental_id').neq('status', 'DISPOSED').order('code'),
    supabase.from('eq_asset_compliance').select('*'),
    fetchAll(() => supabase.from('eq_usage').select('asset_id, project_id, work_date, work_hours, standby_hours, breakdown_hours').gte('work_date', from)),
    supabase.from('eq_work_orders').select('id, number, asset_id, kind, title, priority, status, opened_at').in('status', WO_OPEN).order('opened_at'),
    supabase.from('eq_work_orders').select('asset_id, pm_plan_id, meter_at, done_at').eq('kind', 'PM').eq('status', 'DONE'),
    supabase.from('eq_pm_plans').select('*').eq('is_active', true),
    supabase.from('eq_requests').select('id, number, project_id, class_code, qty, need_from, priority, status').in('status', ['REQUESTED', 'APPROVED', 'PARTIAL']).order('need_from'),
    supabase.from('eq_rentals').select('id, number, asset_id, description, vendor_id, planned_off_hire, status').in('status', ['ON_HIRE', 'OFF_HIRE_REQ']),
    supabase.from('eq_tool_checkouts').select('id, asset_id, to_name, due_back').eq('status', 'OUT'),
    supabase.from('eq_charges').select('project_id, amount, currency, status').eq('period', per),
    supabase.from('eq_doc_status').select('asset_id, doc_type, expires_on, state').in('state', ['EXPIRING', 'EXPIRED', 'MISSING']),
    supabase.rpc('eq_is_dept'),
  ]);
  const assets = as.data ?? [];
  const A = Object.fromEntries(assets.map((a: any) => [a.id, a]));
  const comp = Object.fromEntries((cp.data ?? []).map((c: any) => [c.asset_id, c]));
  const usage = us.data ?? [];
  const byAsset: Record<string, any[]> = {};
  for (const u of usage) (byAsset[u.asset_id] ??= []).push(u);

  const onSite = assets.filter((a: any) => a.status === 'ASSIGNED' && L.cls[a.class_code]?.grp !== 'TOOL');
  const machine = assets.filter((a: any) => L.cls[a.class_code]?.grp !== 'TOOL');
  const fleetU = utilization(onSite.flatMap((a: any) => byAsset[a.id] ?? []), 10);
  const locked = assets.filter((a: any) => comp[a.id]?.locked);
  const lockedOnSite = locked.filter((a: any) => ['ASSIGNED', 'IN_TRANSIT'].includes(a.status));
  const mtd = (ch.data ?? []).reduce((s: number, c: any) => s + Number(c.amount ?? 0), 0);
  const pms = assets.flatMap((a: any) => pmDue(a, (pm.data ?? []).filter((p: any) => p.asset_id === a.id || (!p.asset_id && p.class_code === a.class_code)), (wd.data ?? []).filter((w: any) => w.asset_id === a.id)).filter((d) => d.state !== 'ok').map((d) => ({ a, d })));
  const idleRent = assets.filter((a: any) => ['RENT', 'RENT_WET'].includes(a.ownership) && a.status === 'ASSIGNED' && isIdle(byAsset[a.id] ?? []));
  const idleOwn = assets.filter((a: any) => a.ownership === 'OWN' && a.status === 'ASSIGNED' && L.cls[a.class_code]?.grp !== 'TOOL' && isIdle(byAsset[a.id] ?? []));
  const rentLate = (rn.data ?? []).filter((r: any) => r.planned_off_hire && r.planned_off_hire < t && r.status === 'ON_HIRE');
  const toolsLate = (tc.data ?? []).filter((x: any) => x.due_back && x.due_back < t);
  const fieldReports = (wo.data ?? []).filter((w: any) => w.status === 'REQUESTED');
  const docs = (ds.data ?? []).sort((a: any, b: any) => String(a.expires_on ?? '').localeCompare(String(b.expires_on ?? '')));

  // Breakdown by project
  const projects = Object.values(L.pj).map((p: any) => {
    const ax = onSite.filter((a: any) => a.project_id === p.id);
    const u = utilization(usage.filter((x: any) => x.project_id === p.id), 10);
    const amt = (ch.data ?? []).filter((c: any) => c.project_id === p.id).reduce((s: number, c: any) => s + Number(c.amount ?? 0), 0);
    return { p, n: ax.length, u, amt };
  }).filter((x) => x.n || x.amt);
  const groups = Object.keys(GROUPS).filter((g) => g !== 'TOOL').map((g) => {
    const ax = onSite.filter((a: any) => L.cls[a.class_code]?.grp === g);
    return { g, n: ax.length, u: utilization(ax.flatMap((a: any) => byAsset[a.id] ?? []), 10) };
  });

  const List = ({ title, href, rows, empty }: { title: string; href?: string; rows: React.ReactNode[]; empty: string }) => (
    <section className="card p-4">
      <div className="flex items-baseline justify-between"><p className="font-semibold">{title} <span className="text-muted">{rows.length || ''}</span></p>{href && <Link href={href} className="text-[12px] text-gold">{tx('All →')}</Link>}</div>
      {rows.length ? <ul className="mt-2 divide-y divide-border/60 text-[13px]">{rows.slice(0, 7)}</ul> : <p className="mt-2 text-[13px] text-ok">{empty}</p>}
    </section>
  );
  const AL = ({ a, right, tone }: { a: any; right: React.ReactNode; tone?: string }) => (
    <li className="flex items-center justify-between gap-2 py-1.5"><Link href={`/app/equipment/assets/${a.code}`} className="min-w-0 truncate hover:text-gold"><span className="font-mono text-[12px]">{a.code}</span> · {a.name}</Link><span className={`shrink-0 text-end text-[12px] max-sm:max-w-[55%] max-sm:shrink ${tone ?? 'text-muted'}`}>{right}</span></li>
  );

  return (
    <div className="min-w-0">
      <Head kicker={tx('Plant & Equipment department')} title={tx('Equipment overview')}
        sub={tx('Plant & Equipment is a department separate from Site: it owns the fleet, rents it to projects internally and manages maintenance and documents. Projects request equipment and log daily usage.')}>
        <Link href="/app/equipment/requests" className="btn-ghost">{tx('Requisitions · dispatch')}</Link>
        <Link href="/app/equipment/usage" className="btn-gold">{tx('Log daily usage')}</Link>
      </Head>
      {!dept.data && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-border bg-surface-2 px-3 py-2 text-[12px] text-muted">{tx('Project user view: you can open requisitions, log daily usage / inspections, report breakdowns and take custody of tools. Fleet, rates, maintenance and internal charges are limited to the Plant & Equipment team (EQP-…).')}</p>}
      <div className="space-y-5 p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <Kpi l={tx('Fleet')} v={machine.length} s={tx('{own} owned · {rented} rented / subcontractor · {tools} tools', { own: machine.filter((a: any) => a.ownership === 'OWN').length, rented: machine.filter((a: any) => a.ownership !== 'OWN').length, tools: assets.length - machine.length })} href="/app/equipment/assets" />
          <Kpi l={tx('On project / idle')} v={`${onSite.length} / ${machine.filter((a: any) => a.status === 'AVAILABLE').length}`} s={tx('{t} in transit · {b} broken down / in service', { t: machine.filter((a: any) => a.status === 'IN_TRANSIT').length, b: machine.filter((a: any) => ['BREAKDOWN', 'SERVICE'].includes(a.status)).length })} href="/app/equipment/assets?s=ASSIGNED" />
          <Kpi l={tx('Utilisation · 30 days')} v={pct(fleetU.util)} s={tx('work ÷ (days × 10 h) · {n} h standby', { n: Math.round(fleetU.standby) })} tone={(fleetU.util ?? 0) < 0.5 ? 'text-warn' : 'text-ok'} />
          <Kpi l={tx('Availability')} v={pct(fleetU.avail)} s={tx('{n} h breakdown', { n: Math.round(fleetU.down) })} tone={(fleetU.avail ?? 1) < 0.9 ? 'text-warn' : ''} href="/app/equipment/maintenance" />
          <Kpi l={tx('Internal rent · {p}', { p: periodLabel(per) })} v={money(mtd)} s={tx('{n} draft lines', { n: (ch.data ?? []).filter((c: any) => c.status === 'DRAFT').length })} href={`/app/equipment/charges?p=${per}`} />
          <Kpi l={tx('Locked equipment')} v={locked.length} s={tx('{n} of them on site / in transit', { n: lockedOnSite.length })} tone={lockedOnSite.length ? 'text-danger' : locked.length ? 'text-warn' : 'text-ok'} href="/app/equipment/documents?f=locked" />
        </div>

        <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
          <List title={tx('Locked · on site')} href="/app/equipment/documents?f=locked" empty={tx('No locked equipment on site.')}
            rows={lockedOnSite.map((a: any) => { const c = comp[a.id]; return <AL key={a.id} a={a} tone="text-danger" right={[c.expired && tx('{n} documents expired', { n: c.expired }), c.missing && tx('{n} documents missing', { n: c.missing }), c.last_insp_fail && tx('inspection failed')].filter(Boolean).join(' · ')} />; })} />
          <List title={tx('Documents expiring / missing')} href="/app/equipment/documents" empty={tx('No documents expiring within 30 days.')}
            rows={docs.filter((d: any) => A[d.asset_id]).map((d: any, i: number) => <AL key={i} a={A[d.asset_id]} tone={d.state === 'EXPIRING' ? 'text-warn' : 'text-danger'} right={`${d.doc_type} · ${d.state === 'MISSING' ? tx('none on file') : d.expires_on ? fmtDay(d.expires_on) : tx('no expiry')}`} />)} />
          <List title={tx('Maintenance due / overdue')} href="/app/equipment/maintenance?tab=pm" empty={tx('No periodic maintenance coming up.')}
            rows={pms.sort((x, y) => x.d.left - y.d.left).map(({ a, d }, i) => <AL key={i} a={a} tone={d.state === 'over' ? 'text-danger' : 'text-warn'} right={`${d.plan} · ${d.left < 0 ? tx('{n} {u} overdue', { n: -d.left, u: d.unit === 'h' ? tx('h') : tx('days') }) : tx('{n} {u} left', { n: d.left, u: d.unit === 'h' ? tx('h') : tx('days') })}`} />)} />
          <List title={tx('Breakdown reports')} href="/app/equipment/maintenance" empty={tx('No pending site reports.')}
            rows={fieldReports.map((w: any) => <li key={w.id} className="flex justify-between gap-2 py-1.5"><Link className="truncate hover:text-gold" href={`/app/equipment/maintenance/${w.number}`}>{w.number} · {A[w.asset_id]?.code} · {w.title}</Link><span className="text-[12px] text-muted">{PRIORITY[w.priority]?.l ?? w.priority}</span></li>)} />
          <List title={tx('Pending requisitions')} href="/app/equipment/requests" empty={tx('No pending project requisitions.')}
            rows={(rq.data ?? []).map((r: any) => <li key={r.id} className="flex justify-between gap-2 py-1.5"><Link className="truncate hover:text-gold" href="/app/equipment/requests">{r.number} · {L.pj[r.project_id]?.job_no} · {r.qty}× {L.cls[r.class_code]?.name}</Link><span className={`text-[12px] ${r.need_from < addDays(t, 3) ? 'text-danger' : 'text-muted'}`}>{fmtDay(r.need_from)}</span></li>)} />
          <List title={tx('Idle equipment · return / transfer suggestion')} href="/app/equipment/assets?f=idle" empty={tx('No idle equipment in the last 7 days.')}
            rows={[...idleRent.map((a: any) => <AL key={a.id} a={a} tone="text-danger" right={tx('rented · return it, rent is running')} />), ...idleOwn.map((a: any) => <AL key={a.id} a={a} tone="text-warn" right={tx('owned · {job} · move to another project', { job: L.pj[a.project_id]?.job_no })} />)]} />
          <List title={tx('Past off-hire date')} href="/app/equipment/rentals" empty={tx('No rentals past the off-hire date.')}
            rows={rentLate.map((r: any) => <li key={r.id} className="flex justify-between gap-2 py-1.5"><Link className="truncate hover:text-gold" href="/app/equipment/rentals">{r.number} · {r.description}</Link><span className="text-[12px] text-danger">{fmtDay(r.planned_off_hire)}</span></li>)} />
          <List title={tx('Overdue tool returns')} href="/app/equipment/tools" empty={tx('No overdue tool returns.')}
            rows={toolsLate.map((x: any) => A[x.asset_id] && <AL key={x.id} a={A[x.asset_id]} tone="text-danger" right={`${x.to_name} · ${fmtDay(x.due_back)}`} />).filter(Boolean)} />
        </div>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section className="card overflow-x-auto p-4">
            <p className="font-semibold">{tx('Projects · this month')}</p>
            {projects.length ? <table className="tbl mt-2 min-w-[520px]"><thead><tr><th>{tx('Project')}</th><th className="text-end">{tx('Equipment')}</th><th className="text-end">{tx('Utilisation')}</th><th className="text-end">{tx('Standby')}</th><th className="text-end">{tx('Internal rent (month)')}</th></tr></thead>
              <tbody>{projects.map(({ p, n, u, amt }) => <tr key={p.id}><td>{pjName(p)}</td><td className="text-end">{n}</td><td className="text-end">{pct(u.util)}</td><td className="text-end">{Math.round(u.standby)} {tx('h')}</td><td className="text-end">{money(amt)}</td></tr>)}</tbody></table> : <Empty t={tx('No equipment on projects.')} />}
          </section>
          <section className="card p-4">
            <p className="font-semibold">{tx('Utilisation by group · 30 days')}</p>
            <div className="mt-3 space-y-2">{groups.map(({ g, n, u }) => (
              <div key={g} className="text-[12px]"><div className="flex justify-between"><span>{GROUPS[g]} <span className="text-muted">({n})</span></span><span>{pct(u.util)}</span></div>
                <div className="mt-1 h-2 rounded-full bg-surface-2"><div className={`h-2 rounded-full ${(u.util ?? 0) < 0.5 ? 'bg-warn' : 'bg-gold'}`} style={{ width: `${Math.min(100, Math.round((u.util ?? 0) * 100))}%` }} /></div></div>))}</div>
            <p className="mt-3 text-[11px] text-muted">{tx('Below 50%: equipment is waiting on the project. Consider returning it if rented, or transferring it to another project if owned.')}</p>
          </section>
        </div>

        <section className="card p-4">
          <p className="font-semibold">{tx('Status breakdown')}</p>
          <div className="mt-2 flex flex-wrap gap-2">{Object.entries(STATUS).map(([k, s]) => { const n = assets.filter((a: any) => a.status === k).length; return n ? <Link key={k} href={`/app/equipment/assets?s=${k}`}><Pill p={{ l: `${s.l} · ${n}`, c: s.c }} /></Link> : null; })}
            {Object.entries(OWNERSHIP).map(([k, l]) => { const n = assets.filter((a: any) => a.ownership === k).length; return n ? <Link key={k} href={`/app/equipment/assets?o=${k}`}><Pill p={{ l: `${l} · ${n}`, c: 'border-border text-ink' }} /></Link> : null; })}</div>
        </section>
      </div>
    </div>
  );
}
