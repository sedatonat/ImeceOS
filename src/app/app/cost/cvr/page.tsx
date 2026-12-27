import { canWrite } from '@/lib/rights';
import { Fragment } from 'react';
import { Lock } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Section, Stat, StatGrid, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { needsOther } from '@/lib/approval';
import { fmtDateTime } from '@/lib/format';
import { addMonths, ADJ_TR, fxHistory, loadCost, loadProjects, resolveCur, loadRevenue, rollup, thisMonth, totals, wip } from '@/lib/finance';
import { Help, N0, P0, ProjectBar } from '../nav';
import { addCvrAdjustment, cvrAction, deleteCvrAdjustment } from '../fin-actions';
import { tx } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';

/** Monthly cost–value reconciliation (CVR) and period close (C-12). */
export default async function CVR(props: { searchParams: Promise<{ p?: string; period?: string; pb?: string; kur?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user, profile } = await requireActive();
  const may = await canWrite(supabase, ['fin_forecast_snapshots', 'fin_cvr_adjustments']);
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const period = /^\d{4}-\d{2}$/.test(searchParams.period ?? '') ? searchParams.period! : addMonths(thisMonth(), -1);
  const [{ data: per }, { data: adj }, { data: hist }, { data: wps }] = await Promise.all([
    supabase.from('fin_periods').select('*').eq('project_id', pid).eq('period', period).maybeSingle(),
    supabase.from('fin_cvr_adjustments').select('*').eq('project_id', pid).eq('period', period).order('created_at'),
    supabase.from('fin_periods').select('period, status, cvr, closed_at').eq('project_id', pid).order('period', { ascending: false }).limit(12),
    supabase.from('wps_nodes').select('code, name').order('code'),
  ]);
  const closed = per?.status === 'closed';
  const fx = await fxHistory(supabase, C.cur, C.fxMode);
  const conv = (o: any, p?: string) => Object.fromEntries(Object.entries(o ?? {}).map(([k, x]) => [k, typeof x === 'number' && k !== 'pct' ? fx.at(x, p) : x]));
  let v: any = conv(per?.cvr, period);
  if (!closed) {
    const [d, rev] = await Promise.all([loadCost(supabase, pid, null, C.cur), loadRevenue(supabase, pid, C.cur)]);
    const T = totals(rollup(d)); const w = wip(T, rev);
    let costAdj = 0, valueAdj = 0;
    for (const a of adj ?? []) { const [, sign, side] = ADJ_TR[a.kind]; if (side === 'cost') costAdj += sign * Number(a.amount); else valueAdj += sign * Number(a.amount); }
    v = { cost: T.act, costAdj, adjCost: T.act + costAdj, value: rev.billed, valueAdj, adjValue: rev.billed + valueAdj, margin: rev.billed + valueAdj - (T.act + costAdj), revised_budget: T.rb, eac: T.eac, revenue: rev.revised, forecastMargin: w.margin, earned: w.earned, overUnder: w.overUnder, pct: w.pct };
  }
  const mPct = v.adjValue ? v.margin / v.adjValue : 0, fPct = v.revenue ? v.forecastMargin / v.revenue : 0;
  const prep = !!per?.prepared_by, mine = await needsOther(supabase, user.id, [per?.prepared_by], 'maliyet.fin_budget_changes.change');
  const months = Array.from({ length: 12 }, (_, i) => addMonths(thisMonth(), -i));
  return (
    <div>
      <PageHead title={tx('CVR · period close')} kicker={tx('Cost–value reconciliation · accruals, provisions, unapproved work · WIP · period lock')} status={closed ? <Pill tone="ok">{tx('Closed')}</Pill> : prep ? <Pill tone="warn">{tx('Prepared · awaiting close')}</Pill> : <Pill tone="gold">{tx('Open')}</Pill>}>
        {!closed && !prep && <May write={may('fin_forecast_snapshots')}><form action={cvrAction}><input type="hidden" name="project_id" value={pid} /><input type="hidden" name="period" value={period} /><input type="hidden" name="act" value="prepare" /><button className="btn-gold">{tx('Prepared')}</button></form></May>}
        {!closed && prep && <May write={may('fin_forecast_snapshots')}><form action={cvrAction}><input type="hidden" name="project_id" value={pid} /><input type="hidden" name="period" value={period} /><input type="hidden" name="act" value="close" /><button className="btn-gold" disabled={mine} title={mine ? tx('The preparer cannot close (C-14)') : ''}><Lock size={15} /> {tx('Close period')}</button></form></May>}
        {closed && profile.role === 'admin' && <May write={may('fin_forecast_snapshots')}><form action={cvrAction}><input type="hidden" name="project_id" value={pid} /><input type="hidden" name="period" value={period} /><input type="hidden" name="act" value="reopen" /><button className="btn-ghost">{tx('Reopen (admin)')}</button></form></May>}
      </PageHead>
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} cur={C}>
          <select name="period" defaultValue={period} className="input !w-36 font-mono">{months.map((m) => <option key={m} value={m}>{m}</option>)}</select>
        </ProjectBar>
        {closed && <p className="card flex items-center gap-2 border-ok/40 p-3 text-[13px]"><Lock size={15} className="text-ok" /> {tx('Period {period} was closed on {closed_at}; the figures are a frozen record (', { period, closed_at: fmtDateTime(per?.closed_at) })}{C.cur}{tx(', {note}). Direct costs and adjustments cannot be entered in this period.', { note: fx.note })}</p>}
        <StatGrid cols={4}>
          <Stat label={tx('Adjusted value')} value={N0(v.adjValue)} sub={tx('Certified progress payments {value} · adjustment {valueAdj}', { value: N0(v.value), valueAdj: N0(v.valueAdj) })} />
          <Stat label={tx('Adjusted cost')} value={N0(v.adjCost)} sub={tx('Actual {cost} · adjustment {costAdj}', { cost: N0(v.cost), costAdj: N0(v.costAdj) })} />
          <Stat label={tx('Period-end margin (CVR)')} value={N0(v.margin)} tone={v.margin < 0 ? 'danger' : 'ok'} sub={tx('{mPct} of value', { mPct: P0(mPct) })} />
          <Stat label={tx('Margin at completion (forecast)')} value={N0(v.forecastMargin)} tone={v.forecastMargin < 0 ? 'danger' : 'ok'} sub={tx('{fPct} · contract {revenue} − EAC {eac}', { fPct: P0(fPct), revenue: N0(v.revenue), eac: N0(v.eac) })} />
        </StatGrid>

        <div className="grid gap-5 xl:grid-cols-2">
          <Section title={tx('Reconciliation')} sub={tx('UK CVR pattern: value and cost are adjusted separately')}>
            <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
              <dt className="font-semibold">{tx('Value')}</dt><dd />
              <dt>{tx('Certified progress payments (cumulative gross)')}</dt><dd className="text-end tabular-nums">{N0(v.value)}</dd>
              {(['UNCERT_VALUE', 'VAR_VALUE', 'OVERMEASURE'] as const).map((k) => { const s = (adj ?? []).filter((a) => a.kind === k).reduce((x, a) => x + Number(a.amount), 0); return s ? <Fragment key={k}><dt className="ps-3 text-muted">{ADJ_TR[k][0]}</dt><dd className="text-end tabular-nums">{ADJ_TR[k][1] < 0 ? '− ' : '+ '}{N0(s)}</dd></Fragment> : null; })}
              <dt className="border-t border-border pt-1.5 font-semibold">{tx('Adjusted value')}</dt><dd className="border-t border-border pt-1.5 text-end font-semibold tabular-nums">{N0(v.adjValue)}</dd>
              <dt className="pt-3 font-semibold">{tx('Cost')}</dt><dd />
              <dt>{tx('Actual (invoice + progress payment + direct)')}</dt><dd className="text-end tabular-nums">{N0(v.cost)}</dd>
              {(['ACCRUAL', 'PROVISION', 'PREPAY'] as const).map((k) => { const s = (adj ?? []).filter((a) => a.kind === k).reduce((x, a) => x + Number(a.amount), 0); return s ? <Fragment key={k}><dt className="ps-3 text-muted">{ADJ_TR[k][0]}</dt><dd className="text-end tabular-nums">{ADJ_TR[k][1] < 0 ? '− ' : '+ '}{N0(s)}</dd></Fragment> : null; })}
              <dt className="border-t border-border pt-1.5 font-semibold">{tx('Adjusted cost')}</dt><dd className="border-t border-border pt-1.5 text-end font-semibold tabular-nums">{N0(v.adjCost)}</dd>
              <dt className="border-t-2 border-border pt-2 text-[15px] font-semibold">{tx('Margin')}</dt><dd className={`border-t-2 border-border pt-2 text-end text-[15px] font-semibold tabular-nums ${v.margin < 0 ? 'text-danger' : 'text-ok'}`}>{N0(v.margin)}</dd>
            </dl>
          </Section>
          <Section title={tx('WIP (progress payment status)')} sub={tx('Vista / Sage Intacct WIP schedule')}>
            <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
              <dt>{tx('Revised contract')}</dt><dd className="text-end tabular-nums">{N0(v.revenue)}</dd>
              <dt>EAC</dt><dd className="text-end tabular-nums">{N0(v.eac)}</dd>
              <dt>{tx('Completion % (actual ÷ EAC)')}</dt><dd className="text-end tabular-nums">{P0(v.pct)}</dd>
              <dt>{tx('Earned revenue')}</dt><dd className="text-end tabular-nums">{N0(v.earned)}</dd>
              <dt>{tx('Billed (certified progress payments)')}</dt><dd className="text-end tabular-nums">{N0(v.value)}</dd>
              <dt className="border-t border-border pt-1.5 font-semibold">{v.overUnder >= 0 ? tx('Overbilling') : tx('Underbilling')}</dt><dd className={`border-t border-border pt-1.5 text-end font-semibold tabular-nums ${v.overUnder < 0 ? 'text-warn' : ''}`}>{N0(Math.abs(v.overUnder))}</dd>
              <dt>{tx('Profit to date (earned − actual)')}</dt><dd className="text-end tabular-nums">{N0(v.earned - v.cost)}</dd>
            </dl>
          </Section>
        </div>

        <Section title={tx('Adjustments · {period}', { period })} sub={tx('Each adjustment is coded and justified; locked when the period closes')} pad={false}>
          <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('Type')}</th><th>WPS</th><th>{tx('Reason')}</th><th className="text-end">{tx('Amount')}</th><th></th></tr></thead>
            <tbody>{(adj ?? []).map((a) => <tr key={a.id}><td className="text-[12px]">{ADJ_TR[a.kind]?.[0]}</td><td className="code">{a.wps_code ?? '—'}</td><td>{a.reason}</td><td className="text-end tabular-nums">{N0(Number(a.amount))}</td><td>{!closed && <May write={may('fin_cvr_adjustments')}><form action={deleteCvrAdjustment}><input type="hidden" name="id" value={a.id} /><DeleteButton what={a.reason} className="text-[12px] text-danger">{tx('Delete')}</DeleteButton></form></May>}</td></tr>)}</tbody></table></div>
          {!adj?.length && <Empty compact title={tx('No adjustments')} text={tx('Enter cost not yet invoiced (accrual), provision for future loss and unapproved work value here.')} />}
          {!closed && <May write={may('fin_cvr_adjustments')} hide><form action={addCvrAdjustment} className="grid gap-2 border-t border-border bg-surface-2/40 p-3 sm:grid-cols-[220px_120px_1fr_140px_auto]">
            <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
            <input type="hidden" name="project_id" value={pid} /><input type="hidden" name="period" value={period} />
            <select name="kind" className="input">{Object.entries(ADJ_TR).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
            <input name="wps_code" list="wps" placeholder="WPS" className="input font-mono" />
            <input name="reason" required placeholder={tx('Reason *')} className="input" />
            <input name="amount" required placeholder={tx('Amount *')} className="input text-end" />
            <button className="btn-gold">{tx('Add')}</button>
          </form></May>}
        </Section>

        <Section title={tx('Period history')} pad={false}>
          <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('Period')}</th><th>{tx('Status')}</th><th className="text-end">{tx('Adj. value')}</th><th className="text-end">{tx('Adj. cost')}</th><th className="text-end">{tx('Margin')}</th><th className="text-end">EAC</th><th className="text-end">{tx('Forecast margin')}</th><th>{tx('Closing')}</th></tr></thead>
            <tbody>{(hist ?? []).map((h) => { const c = conv(h.cvr, h.period) as any; return <tr key={h.period}><td><a href={`/app/cost/cvr?p=${pid}&period=${h.period}`} className="code text-gold">{h.period}</a></td><td>{h.status === 'closed' ? <Pill tone="ok">{tx('Closed')}</Pill> : <Pill tone="gold">{tx('Open')}</Pill>}</td><td className="text-end tabular-nums">{N0(c.adjValue)}</td><td className="text-end tabular-nums">{N0(c.adjCost)}</td><td className={`text-end tabular-nums ${c.margin < 0 ? 'text-danger' : ''}`}>{N0(c.margin)}</td><td className="text-end tabular-nums">{N0(c.eac)}</td><td className="text-end tabular-nums">{N0(c.forecastMargin)}</td><td className="text-[12px] text-muted">{fmtDateTime(h.closed_at)}</td></tr>; })}</tbody></table></div>
          {!hist?.length && <Empty compact title={tx('No period records yet')} />}
        </Section>
        <Help>
          <p>{tx('At each month end: (1) for work done but not yet invoiced')} <b>{tx('an accrual')}</b>{tx(', for future losses a')} <b>{tx('provision')}</b> {tx('is entered; (2) work value not yet approved by the client and over-measurement are adjusted; (3) cost control marks it "Prepared"; (4) another authorised person closes the period. On closing, the CVR, WIP and forecast snapshot is frozen; direct costs and adjustments cannot be written to a closed period (database trigger). Only an admin reopens a closed period.')}</p>
          <p>{tx('In an open period values are calculated from today\'s data (certified progress payments and actuals are cumulative to date).')}</p>
        </Help>
      </div>
    </div>
  );
}
