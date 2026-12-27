import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { AlertTriangle, Banknote, FilePlus2, Gauge, HandCoins, Receipt, Scale, Target, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { ActionRow, Empty, More, QuickAction, Section, Stat, StatGrid, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { METHODS, fxHistory, loadCost, loadProjects, resolveCur, loadRevenue, monthLabel, rollup, sCurve, thisMonth, totals, wip } from '@/lib/finance';
import { N0, P0, ProjectBar } from '../nav';
import { tx } from '@/lib/tx';

/** Cost & Finance home page (U-05, U-10): items waiting for you, indicators, S-curve, WIP, most overrunning WPS, EAC trend. */
export default async function Genel(props: { searchParams: Promise<{ p?: string; pb?: string; kur?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['fin_change_events']);
  const { projects, pid, project } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const [d, rev] = await Promise.all([loadCost(supabase, pid, null, C.cur), loadRevenue(supabase, pid, C.cur)]);
  const all = rollup(d); const T = totals(all); const w = wip(T, rev);
  const curve = sCurve(d);
  const leaves = all.filter((r) => d.leaf[r.code]);
  const worst = [...leaves].sort((a, b) => a.over - b.over).filter((r) => r.over < -0.5).slice(0, 6);
  const P = (q: any) => q.then((x: any) => x.count ?? 0);
  const poIds = Array.from(new Set(d.poLines.map((l: any) => l.po_id)));
  const [bch, pco, cco, dcP, ceOpen, invExc, hkW, ipaD, snaps, per] = await Promise.all([
    P(supabase.from('fin_budget_changes').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'pending')),
    P(supabase.from('fin_prime_cos').select('id', { count: 'exact', head: true }).eq('project_id', pid).in('status', ['submitted', 'pending'])),
    P(supabase.from('fin_commitment_cos').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'pending')),
    P(supabase.from('fin_direct_costs').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'pending')),
    P(supabase.from('fin_change_events').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'open')),
    P(supabase.from('invoices').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'exception')),
    poIds.length ? P(supabase.from('hakedis').select('id', { count: 'exact', head: true }).in('po_id', poIds).eq('status', 'waiting')) : Promise.resolve(0),
    P(supabase.from('fin_client_billings').select('id, fin_prime_contracts!inner(project_id)', { count: 'exact', head: true }).eq('fin_prime_contracts.project_id', pid).in('status', ['draft', 'submitted'])),
    supabase.from('fin_forecast_snapshots').select('period, eac, revised_budget').eq('project_id', pid).order('period'),
    supabase.from('fin_periods').select('period, status').eq('project_id', pid).eq('status', 'closed').order('period', { ascending: false }).limit(1),
  ]);
  const lastClosed = per.data?.[0]?.period;
  const prevMonth = (() => { const [y, m] = thisMonth().split('-').map(Number); const dd = new Date(Date.UTC(y, m - 2, 1)); return dd.toISOString().slice(0, 7); })();
  const closeDue = !lastClosed || lastClosed < prevMonth;
  const q = `?p=${pid}`;
  const waits = [
    { n: bch, t: tx('Budget change pending approval'), h: `/app/cost/budget${q}&sekme=degisiklik`, tone: 'warn' as const },
    { n: cco, t: tx('Commitment change pending approval (CCO)'), h: `/app/cost/contracts${q}&sekme=taahhut`, tone: 'warn' as const },
    { n: pco, t: tx('Change pending with client (PCO)'), h: `/app/cost/contracts${q}`, tone: 'gold' as const },
    { n: dcP, t: tx('Direct cost pending approval'), h: `/app/cost/direct${q}&durum=pending`, tone: 'warn' as const },
    { n: invExc, t: tx('Invoice with exception (3-way match failed)'), h: `/app/cost/invoices`, tone: 'danger' as const },
    { n: hkW, t: tx('Subcontractor progress payment pending approval'), h: `/app/cost/progress-payments`, tone: 'warn' as const },
    { n: ipaD, t: tx('Unsettled client progress payment'), h: `/app/cost/client-payments${q}`, tone: 'gold' as const },
    { n: ceOpen, t: tx('Open change event'), h: `/app/cost/changes${q}`, tone: 'gold' as const },
    { n: closeDue ? 1 : 0, t: tx('Period close (CVR) pending · last closed: {a}', { a: lastClosed ?? tx('none') }), h: `/app/cost/cvr${q}&period=${prevMonth}`, tone: 'danger' as const },
  ].filter((x) => x.n > 0);

  // S-curve (SVG, drawn on the server)
  const W = 760, H = 220, pad = 34;
  const max = Math.max(1, ...curve.map((c) => Math.max(c.base, c.forecast, c.actual ?? 0)));
  const x = (i: number) => pad + (i * (W - pad * 2)) / Math.max(curve.length - 1, 1);
  const y = (v: number) => H - pad + 6 - (v / max) * (H - pad * 1.4);
  const path = (vals: (number | null)[]) => vals.map((v, i) => (v === null ? '' : `${i && vals[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join('');
  const nowIdx = curve.findIndex((c) => c.m === thisMonth());
  const fxh = await fxHistory(supabase, C.cur, C.fxMode);
  const snapVals = (snaps.data ?? []).map((s) => fxh.at(Number(s.eac), s.period));

  return (
    <div>
      <PageHead title={tx('Cost & Finance')} kicker={project ? `${project.job_no} · ${project.name} · ${d.cur}` : tx('Select a project')}>
        <May write={may('fin_change_events')} hide><a href={`/app/cost/changes${q}&yeni=1`} className="btn-ghost">{tx('Change event')}</a></May>
        <a href={`/app/cost/cvr${q}`} className="btn-ghost">{tx('Period closing')}</a>
        <a href={`/app/cost${q}`} className="btn-gold">{tx('Cost report')}</a>
      </PageHead>
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} cur={C} />
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-5">
            <StatGrid cols={4}>
              <Stat label={tx('Revised budget')} value={N0(T.rb)} icon={Wallet} sub={tx('Original {ob} · change {b}', { ob: N0(T.ob), b: N0(T.bc + T.aco) })} href={`/app/cost/budget${q}`} />
              <Stat label={tx('EAC (at completion)')} value={N0(T.eac)} icon={Target} tone={T.eac > T.pb ? 'warn' : undefined} sub={snapVals.length > 1 ? tx('{a} vs previous period', { a: N0(T.eac - snapVals[snapVals.length - 1]) }) : `FTC ${N0(T.ftc)}`} spark={snapVals.length > 1 ? snapVals.slice(-8) : undefined} href={`/app/cost/forecast${q}`} />
              <Stat label={tx('Projected over / under')} value={N0(T.over)} icon={T.over < 0 ? TrendingDown : TrendingUp} tone={T.over < -0.5 ? 'danger' : 'ok'} sub={tx('{length} WPS over budget', { length: worst.length })} href={`/app/cost${q}`} />
              <Stat label={tx('Completion (cost)')} value={P0(w.pct)} icon={Gauge} ring={Math.round(w.pct * 100)} sub={tx('Actual {act}', { act: N0(T.act) })} />
            </StatGrid>
            <StatGrid cols={4}>
              <Stat label={tx('Revised contract (revenue)')} value={N0(rev.revised)} icon={HandCoins} sub={rev.pendingCo ? tx('Pending PCO {pendingCo}', { pendingCo: N0(rev.pendingCo) }) : tx('Original {original}', { original: N0(rev.original) })} href={`/app/cost/contracts${q}`} />
              <Stat label={tx('Projected margin')} value={N0(w.margin)} icon={Scale} tone={w.margin < 0 ? 'danger' : 'ok'} sub={rev.revised ? tx('{marginPct} · contract − EAC', { marginPct: P0(w.marginPct) }) : tx('No client contract defined')} />
              <Stat label={w.overUnder >= 0 ? tx('Overbilling') : tx('Underbilling')} value={N0(Math.abs(w.overUnder))} icon={Receipt} tone={w.overUnder < 0 ? 'warn' : 'info'} sub={tx('Certified progress payments {billed} · earned {earned}', { billed: N0(rev.billed), earned: N0(w.earned) })} href={`/app/cost/client-payments${q}`} />
              <Stat label={tx('Collection')} value={N0(rev.received)} icon={Banknote} sub={tx('Receivable {a}', { a: N0(Math.max(rev.billed - rev.received, 0)) })} href={`/app/cost/cash-flow${q}`} />
            </StatGrid>

            <Section title={tx('S-curve · cumulative cost')} sub={tx('Baseline: planned spread of the revised budget · actual · forecast: actual + FTC spread (with the curve and dates on the Forecast tab)')} action={<More href={`/app/cost/forecast${q}`}>{tx('Forecast value')}</More>}>
              {curve.length > 1 ? (
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={tx('S-curve')}>
                  {[0, 0.25, 0.5, 0.75, 1].map((f) => <g key={f}><line x1={pad} x2={W - pad} y1={y(max * f)} y2={y(max * f)} className="stroke-border" strokeDasharray="2 4" /><text x={4} y={y(max * f) + 3} className="fill-muted text-[9px]">{N0((max * f) / 1e6)}M</text></g>)}
                  {nowIdx >= 0 && <line x1={x(nowIdx)} x2={x(nowIdx)} y1={pad / 2} y2={H - pad + 6} className="stroke-muted" strokeDasharray="3 3" />}
                  <path d={path(curve.map((c) => c.base))} fill="none" className="stroke-muted" strokeWidth={1.5} strokeDasharray="5 4" />
                  <path d={path(curve.map((c) => c.forecast))} fill="none" className="stroke-gold" strokeWidth={1.5} strokeOpacity={0.55} />
                  <path d={path(curve.map((c) => c.actual))} fill="none" className="stroke-gold" strokeWidth={2.5} />
                  {curve.map((c, i) => (i % Math.ceil(curve.length / 12) === 0 ? <text key={c.m} x={x(i)} y={H - 6} textAnchor="middle" className="fill-muted text-[9px]">{monthLabel(c.m)}</text> : null))}
                </svg>) : <Empty compact title={tx('No data for the curve')} />}
              <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-muted">
                <span><span className="me-1 inline-block h-0.5 w-4 border-t border-dashed border-muted align-middle" />{tx('Baseline (plan)')}</span>
                <span><span className="me-1 inline-block h-1 w-4 rounded bg-gold align-middle" />{tx('Actual')}</span>
                <span><span className="me-1 inline-block h-0.5 w-4 bg-gold/60 align-middle" />{tx('Forecast value')}</span>
                <span className="ms-auto">{tx('Today: {a}', { a: monthLabel(thisMonth()) })}</span>
              </div>
            </Section>

            <Section title={tx('WPS most over budget')} sub={tx('Projected budget − EAC · negative = overrun')} pad={false} action={<More href={`/app/cost${q}`}>{tx('Report')}</More>}>
              {worst.length ? <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>WPS</th><th>{tx('Name')}</th><th className="text-end">{tx('Projected budget')}</th><th className="text-end">EAC</th><th className="text-end">{tx('Over / under')}</th><th>{tx('Method')}</th></tr></thead>
                <tbody>{worst.map((r) => <tr key={r.code}><td className="code"><Link href={`/app/cost/wps/${encodeURIComponent(r.code)}${q}`} className="text-gold hover:underline">{r.code}</Link></td><td>{r.name}</td><td className="text-end tabular-nums">{N0(r.pb)}</td><td className="text-end tabular-nums">{N0(r.eac)}</td><td className="text-end tabular-nums text-danger">{N0(r.over)}</td><td className="text-[12px] text-muted">{METHODS.find((m) => m[0] === (r.method ?? 'auto'))?.[1] ?? r.method}</td></tr>)}</tbody></table></div>
                : <Empty compact title={tx('No overrunning WPS')} text={tx('EAC is within the projected budget on all WPS nodes.')} />}
            </Section>
          </div>

          <aside className="space-y-5">
            <Section title={tx('Waiting for you')} sub={tx('Approval, settlement and period tasks')} pad={false}>
              <div className="p-1.5">{waits.length ? waits.map((a) => <ActionRow key={a.t} href={a.h} title={a.t} n={a.n} tone={a.tone} />) : <Empty compact title={tx('No pending work')} text={tx('There are no records waiting for approval or closing on this project.')} />}</div>
            </Section>
            <Section title={tx('Quick actions')}>
              <div className="grid gap-2">
                <May write={may('fin_change_events')} hide><QuickAction href={`/app/cost/changes${q}&yeni=1`} icon={AlertTriangle} label={tx('Open a change event')} sub={tx('RFI, site instruction, NCR, client request')} /></May>
                <QuickAction href={`/app/cost/budget${q}&sekme=degisiklik`} icon={FilePlus2} label={tx('Budget change')} sub={tx('Transfer, contingency use')} />
                <QuickAction href={`/app/cost/direct${q}`} icon={Receipt} label={tx('Enter direct cost')} sub={tx('Payroll, expense, cash, internal hire')} />
                <QuickAction href={`/app/cost/client-payments${q}`} icon={HandCoins} label={tx('Client progress payment')} sub={tx('Cumulative % by progress payment schedule')} tone="info" />
              </div>
            </Section>
            <Section title={tx('EAC trend')} sub={tx('Monthly forecast snapshots · {note}', { note: fxh.note })} pad={false}>
              {snaps.data?.length ? <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('Period')}</th><th className="text-end">{tx('Revised budget')}</th><th className="text-end">EAC</th><th className="text-end">{tx('Difference')}</th></tr></thead>
                <tbody>{snaps.data.slice(-6).reverse().map((s) => <tr key={s.period}><td className="font-mono text-[12px]">{s.period}</td><td className="text-end tabular-nums">{N0(fxh.at(Number(s.revised_budget), s.period))}</td><td className="text-end tabular-nums">{N0(fxh.at(Number(s.eac), s.period))}</td><td className={`text-end tabular-nums ${Number(s.revised_budget) - Number(s.eac) < 0 ? 'text-danger' : 'text-ok'}`}>{N0(fxh.at(Number(s.revised_budget) - Number(s.eac), s.period))}</td></tr>)}</tbody></table></div>
                : <Empty compact title={tx('No snapshot')} text={tx('Taken from the Forecast tab or at period close.')} />}
            </Section>
          </aside>
        </div>
      </div>
    </div>
  );
}
