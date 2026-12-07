import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { GROUPS, OWNERSHIP, STATUS, WO_OPEN, addDays, isIdle, money, pct, periodLabel, periodOf, pmDue, today, utilization } from '@/lib/equipment';
import { Empty, Head, Kpi, NotInstalled, Pill, lookups, pjName } from './ui';

export const dynamic = 'force-dynamic';

/** Makina Ekipman özeti: filo durumu, kullanım oranı, iç kira, belge kilidi, bakım ve talepler — tek ekranda "bugün ne yapmalıyım". */
export default async function EquipmentHome() {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const t = today(), from = addDays(t, -30), per = periodOf(t);
  const [as, cp, us, wo, wd, pm, rq, rn, tc, ch, ds, dept] = await Promise.all([
    supabase.from('eq_assets').select('id, code, name, class_code, ownership, status, project_id, hour_meter, rental_id').neq('status', 'DISPOSED').order('code'),
    supabase.from('eq_asset_compliance').select('*'),
    supabase.from('eq_usage').select('asset_id, project_id, work_date, work_hours, standby_hours, breakdown_hours').gte('work_date', from).limit(20000),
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

  // Proje kırılımı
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
      <div className="flex items-baseline justify-between"><p className="font-semibold">{title} <span className="text-muted">{rows.length || ''}</span></p>{href && <Link href={href} className="text-[12px] text-gold">Tümü →</Link>}</div>
      {rows.length ? <ul className="mt-2 divide-y divide-border/60 text-[13px]">{rows.slice(0, 7)}</ul> : <p className="mt-2 text-[13px] text-ok">{empty}</p>}
    </section>
  );
  const AL = ({ a, right, tone }: { a: any; right: React.ReactNode; tone?: string }) => (
    <li className="flex items-center justify-between gap-2 py-1.5"><Link href={`/app/equipment/assets/${a.code}`} className="min-w-0 truncate hover:text-gold"><span className="font-mono text-[12px]">{a.code}</span> · {a.name}</Link><span className={`shrink-0 text-[12px] ${tone ?? 'text-muted'}`}>{right}</span></li>
  );

  return (
    <div className="min-w-0">
      <Head kicker="Makina Ekipman departmanı" title="Equipment özeti"
        sub="Makina Ekipman Saha'dan bağımsız bir departmandır: filoyu sahiplenir, projelere iç kira ile verir, bakım ve belgeleri yönetir. Projeler ekipmanı talep eder ve günlük kullanımı girer.">
        <Link href="/app/equipment/requests" className="btn-ghost">Talepler · sevk</Link>
        <Link href="/app/equipment/usage" className="btn-gold">Günlük kullanım gir</Link>
      </Head>
      {!dept.data && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-border bg-surface-2 px-3 py-2 text-[12px] text-muted">Proje kullanıcısı görünümü: talep açabilir, günlük kullanım / muayene girebilir, arıza bildirebilir ve alet zimmeti alabilirsiniz. Filo, oran, bakım ve iç kira yalnız Makina Ekipman ekibine (EQP-…) açıktır.</p>}
      <div className="space-y-5 p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <Kpi l="Filo" v={machine.length} s={`${machine.filter((a: any) => a.ownership === 'OWN').length} özmal · ${machine.filter((a: any) => a.ownership !== 'OWN').length} kiralık / taşeron · ${assets.length - machine.length} alet`} href="/app/equipment/assets" />
          <Kpi l="Projede / boşta" v={`${onSite.length} / ${machine.filter((a: any) => a.status === 'AVAILABLE').length}`} s={`${machine.filter((a: any) => a.status === 'IN_TRANSIT').length} yolda · ${machine.filter((a: any) => ['BREAKDOWN', 'SERVICE'].includes(a.status)).length} arızalı/serviste`} href="/app/equipment/assets?s=ASSIGNED" />
          <Kpi l="Kullanım oranı · 30 gün" v={pct(fleetU.util)} s={`çalışma ÷ (gün × 10 sa) · ${Math.round(fleetU.standby)} sa bekleme`} tone={(fleetU.util ?? 0) < 0.5 ? 'text-warn' : 'text-ok'} />
          <Kpi l="Kullanılabilirlik" v={pct(fleetU.avail)} s={`${Math.round(fleetU.down)} sa arıza`} tone={(fleetU.avail ?? 1) < 0.9 ? 'text-warn' : ''} href="/app/equipment/maintenance" />
          <Kpi l={`İç kira · ${periodLabel(per)}`} v={money(mtd)} s={`${(ch.data ?? []).filter((c: any) => c.status === 'DRAFT').length} taslak satır`} href={`/app/equipment/charges?p=${per}`} />
          <Kpi l="Kilitli ekipman" v={locked.length} s={`${lockedOnSite.length} tanesi sahada / yolda`} tone={lockedOnSite.length ? 'text-danger' : locked.length ? 'text-warn' : 'text-ok'} href="/app/equipment/documents?f=locked" />
        </div>

        <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
          <List title="Kilitli · sahada" href="/app/equipment/documents?f=locked" empty="Sahada kilitli ekipman yok."
            rows={lockedOnSite.map((a: any) => { const c = comp[a.id]; return <AL key={a.id} a={a} tone="text-danger" right={[c.expired && `${c.expired} belge geçti`, c.missing && `${c.missing} belge yok`, c.last_insp_fail && 'muayene RET'].filter(Boolean).join(' · ')} />; })} />
          <List title="Belgesi bitiyor / eksik" href="/app/equipment/documents" empty="30 gün içinde biten belge yok."
            rows={docs.filter((d: any) => A[d.asset_id]).map((d: any, i: number) => <AL key={i} a={A[d.asset_id]} tone={d.state === 'EXPIRING' ? 'text-warn' : 'text-danger'} right={`${d.doc_type} · ${d.state === 'MISSING' ? 'yok' : d.expires_on}`} />)} />
          <List title="Bakımı gelen / geçen" href="/app/equipment/maintenance?tab=pm" empty="Yaklaşan periyodik bakım yok."
            rows={pms.sort((x, y) => x.d.left - y.d.left).map(({ a, d }, i) => <AL key={i} a={a} tone={d.state === 'over' ? 'text-danger' : 'text-warn'} right={`${d.plan} · ${d.left < 0 ? `${-d.left} ${d.unit === 'h' ? 'sa' : 'gün'} geçti` : `${d.left} ${d.unit === 'h' ? 'sa' : 'gün'} kaldı`}`} />)} />
          <List title="Arıza bildirimleri" href="/app/equipment/maintenance" empty="Bekleyen saha bildirimi yok."
            rows={fieldReports.map((w: any) => <li key={w.id} className="flex justify-between gap-2 py-1.5"><Link className="truncate hover:text-gold" href={`/app/equipment/maintenance/${w.number}`}>{w.number} · {A[w.asset_id]?.code} · {w.title}</Link><span className="text-[12px] text-muted">{w.priority}</span></li>)} />
          <List title="Bekleyen talepler" href="/app/equipment/requests" empty="Bekleyen proje talebi yok."
            rows={(rq.data ?? []).map((r: any) => <li key={r.id} className="flex justify-between gap-2 py-1.5"><Link className="truncate hover:text-gold" href="/app/equipment/requests">{r.number} · {L.pj[r.project_id]?.job_no} · {r.qty}× {L.cls[r.class_code]?.name}</Link><span className={`text-[12px] ${r.need_from < addDays(t, 3) ? 'text-danger' : 'text-muted'}`}>{r.need_from}</span></li>)} />
          <List title="Atıl ekipman · iade / transfer önerisi" href="/app/equipment/assets?f=idle" empty="Son 7 günde atıl ekipman yok."
            rows={[...idleRent.map((a: any) => <AL key={a.id} a={a} tone="text-danger" right="kiralık · iade et, kira işliyor" />), ...idleOwn.map((a: any) => <AL key={a.id} a={a} tone="text-warn" right={`özmal · ${L.pj[a.project_id]?.job_no} · başka projeye ver`} />)]} />
          <List title="Kira iade tarihi geçen" href="/app/equipment/rentals" empty="İade tarihi geçen kiralama yok."
            rows={rentLate.map((r: any) => <li key={r.id} className="flex justify-between gap-2 py-1.5"><Link className="truncate hover:text-gold" href="/app/equipment/rentals">{r.number} · {r.description}</Link><span className="text-[12px] text-danger">{r.planned_off_hire}</span></li>)} />
          <List title="Geciken alet iadesi" href="/app/equipment/tools" empty="Geciken alet iadesi yok."
            rows={toolsLate.map((x: any) => A[x.asset_id] && <AL key={x.id} a={A[x.asset_id]} tone="text-danger" right={`${x.to_name} · ${x.due_back}`} />).filter(Boolean)} />
        </div>

        <div className="grid gap-3 xl:grid-cols-[1.4fr_1fr]">
          <section className="card overflow-x-auto p-4">
            <p className="font-semibold">Projeler · bu ay</p>
            {projects.length ? <table className="tbl mt-2 min-w-[520px]"><thead><tr><th>Proje</th><th className="text-end">Ekipman</th><th className="text-end">Kullanım oranı</th><th className="text-end">Bekleme</th><th className="text-end">İç kira (ay)</th></tr></thead>
              <tbody>{projects.map(({ p, n, u, amt }) => <tr key={p.id}><td>{pjName(p)}</td><td className="text-end">{n}</td><td className="text-end">{pct(u.util)}</td><td className="text-end">{Math.round(u.standby)} sa</td><td className="text-end">{money(amt)}</td></tr>)}</tbody></table> : <Empty t="Projede ekipman yok." />}
          </section>
          <section className="card p-4">
            <p className="font-semibold">Gruba göre kullanım oranı · 30 gün</p>
            <div className="mt-3 space-y-2">{groups.map(({ g, n, u }) => (
              <div key={g} className="text-[12px]"><div className="flex justify-between"><span>{GROUPS[g]} <span className="text-muted">({n})</span></span><span>{pct(u.util)}</span></div>
                <div className="mt-1 h-2 rounded-full bg-surface-2"><div className={`h-2 rounded-full ${(u.util ?? 0) < 0.5 ? 'bg-warn' : 'bg-gold'}`} style={{ width: `${Math.min(100, Math.round((u.util ?? 0) * 100))}%` }} /></div></div>))}</div>
            <p className="mt-3 text-[11px] text-muted">%50 altı: ekipman projede bekliyor. Kiralık ise iade, özmal ise başka projeye transfer değerlendirilir.</p>
          </section>
        </div>

        <section className="card p-4">
          <p className="font-semibold">Durum dağılımı</p>
          <div className="mt-2 flex flex-wrap gap-2">{Object.entries(STATUS).map(([k, s]) => { const n = assets.filter((a: any) => a.status === k).length; return n ? <Link key={k} href={`/app/equipment/assets?s=${k}`}><Pill p={{ l: `${s.l} · ${n}`, c: s.c }} /></Link> : null; })}
            {Object.entries(OWNERSHIP).map(([k, l]) => { const n = assets.filter((a: any) => a.ownership === k).length; return n ? <Link key={k} href={`/app/equipment/assets?o=${k}`}><Pill p={{ l: `${l} · ${n}`, c: 'border-border text-ink' }} /></Link> : null; })}</div>
        </section>
      </div>
    </div>
  );
}
