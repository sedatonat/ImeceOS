import { canWrite } from '@/lib/rights';
import { Select, May } from '@/components/ui';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDay, pctText } from '@/lib/format';
import { STAGES, kraljic, KRAL_ORDER } from '@/lib/procstages';
import { saveSchedule, saveStages } from '../actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { loadPackageFloats } from '@/lib/proc-float-load';
import { simulateDelivery, seedOf } from '@/lib/sched-risk';
import { todayIst } from '@/lib/day';
import { numberInput } from '@/lib/number';

/** Procurement schedule (MAS/MEM): 11 stages per package · baseline / forecast / actual. Red when there is no actual date and the forecast is past baseline. */
export default async function Takvim(props: { searchParams: Promise<{ all?: string; p?: string; k?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['proc_schedule_stages', 'proc_schedule']);
  const [{ data: sched }, { data: st }, { data: projects }, { data: mrs }, { data: pos }] = await Promise.all([
    supabase.from('proc_schedule').select('*').order('package_code'),
    supabase.from('proc_schedule_stages').select('*'),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('mr').select('id, number').order('created_at', { ascending: false }).limit(300),
    supabase.from('po').select('id, number').order('created_at', { ascending: false }).limit(300),
  ]);
  const today = todayIst();
  const [floats, { data: people }] = await Promise.all([loadPackageFloats(supabase, today), supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').limit(1000)]);
  const fl = (id: string) => floats.find((x) => x.id === id);
  // Monte Carlo (0086): triangular lead time, seeded per package so the numbers are stable between renders.
  const mc = new Map((sched ?? []).map((p: any) => { const f = fl(p.id); return [p.id, f ? simulateDelivery({ ros: f.ros, today, leadWeeks: p.lead_weeks, leadOpt: p.lead_weeks_opt, leadPess: p.lead_weeks_pess, approvalWeeks: p.approval_weeks, inspectionWeeks: p.inspection_weeks, orderDate: f.order_date, expectedDelivery: f.basis === 'forecast' ? f.expected : null, delivered: f.delivered }, 2000, seedOf(p.id)) : null]; }));
  const cell = (sid: string, s: number) => st?.find((x) => x.schedule_id === sid && x.stage === s);
  const sel = sched?.find((x) => x.id === searchParams.p);
  const kq = (p: any) => kraljic(p.supply_risk, p.profit_impact);
  const rowsAll = [...(sched ?? [])].sort((a: any, b: any) => (KRAL_ORDER[kq(a)?.k ?? 'z'] ?? 9) - (KRAL_ORDER[kq(b)?.k ?? 'z'] ?? 9) || a.package_code.localeCompare(b.package_code));
  const list = searchParams.k ? rowsAll.filter((p: any) => (kq(p)?.k ?? 'none') === searchParams.k) : rowsAll;
  const RISK = [[1, tx('Low')], [2, tx('Medium')], [3, tx('High')]] as const;
  return (
    <div>
      <PageHead title={tx('Procurement schedule')} kicker={tx('11 stages per package · baseline / forecast / actual · delays in red')}><Link href="/app/expediting" className="btn-ghost">{tx('Expediting board')}</Link></PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <section className="card p-3">
          <p className="kicker mb-2">{tx('Difficulty (Kraljic) · supply risk × profit impact · ordered strategic → routine')}</p>
          <div className="flex flex-wrap gap-2 text-[12px]">
            {[['strategic', tx('Strategic')], ['bottleneck', tx('Bottleneck')], ['leverage', tx('Leverage')], ['routine', tx('Routine')], ['none', tx('Unrated')]].map(([k, l]) => { const n = rowsAll.filter((p: any) => (kq(p)?.k ?? 'none') === k).length; return <Link key={k} href={searchParams.k === k ? '?' : `?k=${k}`} className={`rounded-lg border px-3 py-1 ${searchParams.k === k ? 'border-gold text-gold' : 'border-border text-muted'}`}>{l} · {n}</Link>; })}
          </div>
          <p className="mt-2 text-[11px] text-muted">{tx('Strategic: start early, alternative source, weekly follow-up · Bottleneck: buffer stock, long-lead monitoring · Leverage: competition, bulk buying · Routine: catalogue, minimum stock.')}</p>
        </section>
        <section className="card overflow-x-auto p-2">
          <table className="tbl text-[11px]"><thead><tr><th>{tx('Package')}</th><th>{tx('Title')}</th><th>{tx('Criticality')}</th><th className="text-end">{tx('Lead (wk)')}</th><th>ROS</th><th>{tx('Latest order')}</th><th className="text-end" title={tx('Days between ROS and expected delivery; negative = late')}>{tx('Float (d)')}</th><th title={tx('Simulated delivery date, 50 % / 80 % confidence (triangular lead time, 2000 runs)')}>P50 / P80</th><th className="text-end" title={tx('Share of simulated runs delivered on or before ROS')}>{tx('P(ROS)')}</th><th>{tx('Next stage')}</th></tr></thead>
            <tbody>{firstRows(list, searchParams).map((p: any) => (
              <tr key={p.id}><td><Link href={`?p=${p.id}`} className="font-mono text-gold">{p.package_code}</Link></td><td className="min-w-[160px]">{p.title}</td><td>{p.criticality === 'long_lead' ? tx('Long lead') : p.criticality === 'critical' ? tx('Critical') : tx('Normal')}<span className={`block ${kq(p)?.tone ?? 'text-muted'}`} title={kq(p)?.note}>{kq(p)?.l ?? '—'}</span></td><td className="text-end">{p.lead_weeks ?? ''}</td>
                {(() => { const f = fl(p.id); return <><td className="whitespace-nowrap">{fmtDay(f?.ros)}</td><td className={`whitespace-nowrap ${f?.latestOrder && !p.po_id && f.latestOrder < today ? 'text-danger' : ''}`}>{fmtDay(f?.latestOrder)}</td><td className={`text-end tabular-nums ${f?.float == null ? 'text-muted' : f.float < 0 ? 'font-semibold text-danger' : f.float < 14 ? 'text-warn' : 'text-ok'}`} title={f?.expected ? tx('expected {d}', { d: fmtDay(f.expected) }) : undefined}>{f?.basis === 'delivered' ? '✓' : f?.float ?? '—'}</td>{(() => { const m = mc.get(p.id); return <><td className="whitespace-nowrap">{m ? <>{fmtDay(m.p50)}<span className="block text-muted">{fmtDay(m.p80)}</span></> : '—'}</td><td className={`text-end tabular-nums ${m?.pMeet == null ? 'text-muted' : m.pMeet < 0.5 ? 'font-semibold text-danger' : m.pMeet < 0.8 ? 'text-warn' : 'text-ok'}`}>{m?.pMeet == null ? '—' : pctText(m.pMeet * 100)}</td></>; })()}</>; })()}
                {(() => { const i = STAGES.findIndex((_, n) => !cell(p.id, n + 1)?.actual), done = STAGES.filter((_, n) => cell(p.id, n + 1)?.actual).length;
                  if (i < 0) return <td className="text-ok">{tx('All done')}</td>;
                  const c = cell(p.id, i + 1), due = c?.forecast ?? c?.baseline, late = due && due < today, slip = c?.baseline && c?.forecast && c.forecast > c.baseline;
                  return <td><span className={late ? 'text-danger' : slip ? 'text-warn' : ''}>{i + 1}. {STAGES[i]}{due ? ` · ${fmtDay(due)}` : ''}</span><span className="block text-muted">{tx('{a} of {b} done', { a: done, b: STAGES.length })}</span></td>; })()}</tr>))}</tbody></table><MoreRows of={list.length} />
          {!sched?.length && <p className="p-3 text-sm text-muted">{tx('No packages.')}</p>}
        </section>

        {(sched ?? []).length > 0 && (() => {
          const all = (st ?? []).flatMap((c) => [c.baseline, c.forecast, c.actual]).filter(Boolean) as string[];
          if (!all.length) return null;
          const min = Date.parse(all.reduce((a, b) => (a < b ? a : b))) - 7 * 864e5, max = Date.parse(all.reduce((a, b) => (a > b ? a : b))) + 7 * 864e5;
          const W = 900, LBL = 150, x = (d: string) => LBL + ((Date.parse(d) - min) / (max - min)) * (W - LBL - 10);
          const rows = sel ? STAGES.map((s, i) => ({ k: `${i + 1}. ${s}`, cs: [cell(sel.id, i + 1)].filter(Boolean) as any[] })) : firstRows(list, searchParams).map((p: any) => ({ k: `${kq(p) ? kq(p)!.l[0] + ' · ' : ''}${p.package_code}`, cs: (st ?? []).filter((c) => c.schedule_id === p.id) }));
          const H = 22 * rows.length + 30;
          const months: string[] = []; for (let t = min; t <= max; t += 30 * 864e5) months.push(new Date(t).toISOString().slice(0, 7));
          return (
            <section className="card overflow-x-auto p-3">
              <p className="mb-1 font-semibold">{sel ? tx('{package_code} · stage chart', { package_code: sel.package_code }) : tx('All packages · at a glance')} <span className="ms-2 text-[11px] font-normal text-muted">{tx('◆ baseline · ◆ forecast · ● actual · | today')}</span></p>
              <svg width={W} height={H} className="text-[10px]">
                {months.map((m) => <g key={m}><line x1={x(m + '-01')} x2={x(m + '-01')} y1={14} y2={H} stroke="rgb(var(--c-border))" /><text x={x(m + '-01') + 2} y={10} fill="rgb(var(--c-muted))">{m}</text></g>)}
                <line x1={x(today)} x2={x(today)} y1={12} y2={H} stroke="rgb(var(--c-danger))" strokeDasharray="3 3" />
                {rows.map((r, i) => { const y = 30 + i * 22; const bs = r.cs.map((c) => c.baseline).filter(Boolean).sort(); const fs = r.cs.map((c) => c.forecast ?? c.baseline).filter(Boolean).sort(); return (
                  <g key={r.k}>
                    <text x={0} y={y + 4} fill="rgb(var(--c-ink))">{r.k.length > 24 ? r.k.slice(0, 23) + '…' : r.k}</text>
                    {bs.length > 1 && <line x1={x(bs[0])} x2={x(bs[bs.length - 1])} y1={y} y2={y} stroke="rgb(var(--c-muted))" strokeWidth={6} opacity={0.35} />}
                    {fs.length > 1 && <line x1={x(fs[0])} x2={x(fs[fs.length - 1])} y1={y + 6} y2={y + 6} stroke="rgb(var(--c-warn))" strokeWidth={3} opacity={0.7} />}
                    {r.cs.map((c, j) => <g key={j}>
                      {c.baseline && <rect x={x(c.baseline) - 3} y={y - 3} width={6} height={6} transform={`rotate(45 ${x(c.baseline)} ${y})`} fill="rgb(var(--c-muted))" />}
                      {c.forecast && <rect x={x(c.forecast) - 3} y={y + 3} width={6} height={6} transform={`rotate(45 ${x(c.forecast)} ${y + 6})`} fill="rgb(var(--c-warn))" />}
                      {c.actual && <circle cx={x(c.actual)} cy={y} r={4} fill="rgb(var(--c-ok))" />}
                      {!c.actual && (c.forecast ?? c.baseline) && (c.forecast ?? c.baseline) < today && <circle cx={x((c.forecast ?? c.baseline)!)} cy={y} r={5} fill="none" stroke="rgb(var(--c-danger))" />}
                    </g>)}
                  </g>); })}
              </svg>
            </section>);
        })()}
        {sel && (
          <May write={may('proc_schedule_stages')}><form action={saveStages} className="card overflow-x-auto p-4">
            <input type="hidden" name="schedule_id" value={sel.id} />
            <p className="kicker">{sel.package_code} · {sel.title}</p>
            <div className="mt-2 flex gap-2"><Select name="mr_id" defaultValue={sel.mr_id ?? ''} className="input !w-64"><option value="">{tx('Link MR')}</option>{(mrs ?? []).map((m) => <option key={m.id} value={m.id}>{m.number}</option>)}</Select><Select name="po_id" defaultValue={sel.po_id ?? ''} className="input !w-64"><option value="">{tx('Link PO')}</option>{(pos ?? []).map((m) => <option key={m.id} value={m.id}>{m.number}</option>)}</Select>
              <select name="supply_risk" defaultValue={sel.supply_risk ?? ''} className="input !w-44"><option value="">{tx('Supply risk')}</option>{RISK.map(([v, l]) => <option key={v} value={v}>{tx('Risk: {l}', { l })}</option>)}</select>
              <select name="profit_impact" defaultValue={sel.profit_impact ?? ''} className="input !w-44"><option value="">{tx('Profit impact')}</option>{RISK.map(([v, l]) => <option key={v} value={v}>{tx('Impact: {l}', { l })}</option>)}</select>
              <input inputMode="numeric" name="lead_weeks" defaultValue={numberInput(sel.lead_weeks)} placeholder={tx('Procurement (weeks)')} className="input !w-32" />
              <select name="criticality" defaultValue={sel.criticality ?? 'normal'} className="input !w-36"><option value="normal">Normal</option><option value="long_lead">{tx('Long lead')}</option><option value="critical">{tx('Critical')}</option></select></div>
            <div className="mt-2 flex flex-wrap items-end gap-2 text-[11px] text-muted">
              <label>{tx('ROS (required on site)')}<DateField name="ros_date" defaultValue={sel.ros_date ?? ''} className="input !w-36" /></label>
              <label title={tx('Optimistic / pessimistic lead time for the schedule risk; empty = ±20 % around the lead time')}>{tx('Lead optimistic (wk)')}<input inputMode="numeric" name="lead_weeks_opt" defaultValue={numberInput(sel.lead_weeks_opt)} className="input !w-24" /></label>
              <label title={tx('Optimistic / pessimistic lead time for the schedule risk; empty = ±20 % around the lead time')}>{tx('Lead pessimistic (wk)')}<input inputMode="numeric" name="lead_weeks_pess" defaultValue={numberInput(sel.lead_weeks_pess)} className="input !w-24" /></label>
              <label>{tx('Approval buffer (wk)')}<input inputMode="numeric" name="approval_weeks" defaultValue={numberInput(sel.approval_weeks ?? 0)} className="input !w-24" /></label>
              <label>{tx('Inspection buffer (wk)')}<input inputMode="numeric" name="inspection_weeks" defaultValue={numberInput(sel.inspection_weeks ?? 0)} className="input !w-24" /></label>
              <label>{tx('Expected delivery')}<DateField name="expected_delivery" defaultValue={sel.expected_delivery ?? ''} className="input !w-36" /></label>
              <label>{tx('Buyer')}<Select name="buyer" defaultValue={sel.buyer ?? ''} className="input !w-44"><option value="">—</option>{(people ?? []).map((u: any) => <option key={u.id} value={u.id}>{[u.first_name, u.last_name].filter(Boolean).join(' ') || u.email}</option>)}</Select></label>
              <label>{tx('Expeditor')}<Select name="expeditor" defaultValue={sel.expeditor ?? ''} className="input !w-44"><option value="">—</option>{(people ?? []).map((u: any) => <option key={u.id} value={u.id}>{[u.first_name, u.last_name].filter(Boolean).join(' ') || u.email}</option>)}</Select></label>
              {(() => { const f = fl(sel.id); return f?.float != null ? <span className={f.float < 0 ? 'text-danger' : 'text-ok'}>{tx('Latest order {o} · expected {e} · float {f} d', { o: fmtDay(f.latestOrder), e: fmtDay(f.expected), f: f.float })}</span> : null; })()}
            </div>
            <table className="tbl mt-2"><thead><tr><th>{tx('Stage')}</th><th>{tx('Baseline')}</th><th>{tx('Forecast date')}</th><th>{tx('Actual date')}</th></tr></thead>
              <tbody>{STAGES.map((s, i) => { const c = cell(sel.id, i + 1); return <tr key={i}><td>{i + 1}. {s}</td><td><DateField name={`b${i + 1}`} defaultValue={c?.baseline ?? ''} className="input !py-0.5" /></td><td><DateField name={`f${i + 1}`} defaultValue={c?.forecast ?? ''} className="input !py-0.5" /></td><td><DateField name={`a${i + 1}`} defaultValue={c?.actual ?? ''} className="input !py-0.5" /></td></tr>; })}</tbody></table>
            <button className="btn-gold mt-2">{tx('Save')}</button>
          </form></May>
        )}
        <May write={may('proc_schedule')}><form action={saveSchedule} className="card grid gap-2 p-4 sm:grid-cols-6">
          <p className="kicker sm:col-span-6">{tx('New package')}</p>
          <select name="project_id" className="input">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select>
          <input name="package_code" required placeholder={tx('Package code (PH06)')} className="input" /><input name="title" required placeholder={tx('Title')} className="input sm:col-span-2" /><input name="wps_code" placeholder="WPS" className="input" />
          <select name="criticality" className="input"><option value="normal">Normal</option><option value="long_lead">{tx('Long lead')}</option><option value="critical">{tx('Critical')}</option></select>
          <select name="supply_risk" className="input"><option value="">{tx('Supply risk')}</option>{RISK.map(([v, l]) => <option key={v} value={v}>{tx('Risk: {l}', { l })}</option>)}</select>
          <select name="profit_impact" className="input"><option value="">{tx('Profit impact')}</option>{RISK.map(([v, l]) => <option key={v} value={v}>{tx('Impact: {l}', { l })}</option>)}</select>
          <input name="lead_weeks" placeholder={tx('Lead time (weeks)')} className="input" />
          <button className="btn-gold sm:col-span-6 sm:w-32">{tx('Add')}</button>
        </form></May>
      </div>
    </div>
  );
}
