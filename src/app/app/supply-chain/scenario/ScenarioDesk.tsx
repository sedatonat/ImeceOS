'use client';
import { useMemo } from 'react';
import { PageTitle } from '../PageTitle';
import { DataTable, LineDrawer, lineCols, ProjectSelect, useLines, useUrlState } from '../parts';
import { Pill } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { NO_CHANGE, percent, SCENARIO_RANGE, scenarioSlack, shortUsd, total, type ProjectName, type Scenario, type SupplyLine } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';

const KEYS = Object.keys(NO_CHANGE) as (keyof Scenario)[];
const clamp = (k: keyof Scenario, v: number) => Math.min(SCENARIO_RANGE[k][1], Math.max(SCENARIO_RANGE[k][0], Number.isFinite(v) ? Math.round(v) : 0));
const read = (s: string): Scenario => { const p = s.split(','); return Object.fromEntries(KEYS.map((k, i) => [k, clamp(k, +(p[i] ?? 0))])) as Scenario; };
const write = (s: Scenario) => KEYS.map((k) => s[k]).join(',');
const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

export default function ScenarioDesk({ lines, projects, today, avgLead }: { lines: SupplyLine[]; projects: ProjectName[]; today: string; avgLead: number }) {
  const [project, setProject] = useUrlState('project');
  const [raw, setRaw] = useUrlState('s', write(NO_CHANGE)); // in the address, so a scenario can be sent to someone
  const s = useMemo(() => read(raw), [raw]);
  const { name, urgent, open, setOpen } = useLines(lines, projects);
  const rows = useMemo(() => urgent.filter((l) => l.open && l.slack !== null && (!project || l.job === project)).map((l) => ({ l, now: l.slack!, then: scenarioSlack(l, s, avgLead)! })), [urgent, project, s, avgLead]);
  const before = rows.filter((r) => r.now < 0), after = rows.filter((r) => r.then < 0);
  const hit = rows.filter((r) => r.now >= 0 && r.then < 0).sort((a, b) => a.then - b.then), saved = rows.filter((r) => r.now < 0 && r.then >= 0).sort((a, b) => (b.l.usd ?? 0) - (a.l.usd ?? 0));
  const diff = after.length - before.length;
  const shown = hit.length ? hit : saved.length ? saved : before;
  const per = projects.filter((p) => !project || p.job === project).map((p) => ({ ...p, b: before.filter((r) => r.l.job === p.job).length, a: after.filter((r) => r.l.job === p.job).length }));
  const max = Math.max(1, ...per.flatMap((p) => [p.a, p.b])), worse = per.filter((p) => p.a > p.b).length;
  const c = lineCols(name);
  const F: Record<keyof Scenario, { label: string; hint: string; unit: (n: number) => string }> = {
    vendor: { label: tx('Vendor lead time'), hint: tx('Production and preparation take longer or shorter'), unit: (n) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${percent(Math.abs(n))}` },
    transit: { label: tx('Road and customs'), hint: tx('Waiting at port, border or customs'), unit: (n) => tx('{n} days', { n: signed(n) }) },
    approval: { label: tx('Faster approvals'), hint: tx('Days gained on MR, quote and order approvals'), unit: (n) => tx('{n} days', { n }) },
    receiving: { label: tx('Faster quality check and receiving'), hint: tx('Days gained while waiting in the warehouse'), unit: (n) => tx('{n} days', { n }) },
  };
  const presets: [string, Scenario][] = [
    [tx('Port closed for 14 days'), { ...NO_CHANGE, transit: 14 }], [tx('Vendors 30% slower'), { ...NO_CHANGE, vendor: 30 }],
    [tx('Speed up approvals'), { ...NO_CHANGE, approval: 10, receiving: 3 }],
  ];
  return (
    <div>
      <PageTitle title={tx('Scenario desk')} sub={tx('If this happens, which site stops?')}><ProjectSelect projects={projects} value={project} onChange={setProject} /></PageTitle>
      <div className="grid items-start gap-5 p-4 sm:p-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        <section className="card p-4 xl:sticky xl:top-4">
          <h2 className="text-[15px] font-semibold">{tx('What should change?')}</h2>
          <div className="mt-2 divide-y divide-border/60">
            {KEYS.map((k) => (
              <label key={k} className="block py-3">
                <span className="flex items-baseline justify-between gap-3 text-[13px]"><span className="font-medium">{F[k].label}</span><output className="font-semibold tabular-nums">{F[k].unit(s[k])}</output></span>
                <input type="range" min={SCENARIO_RANGE[k][0]} max={SCENARIO_RANGE[k][1]} value={s[k]} onChange={(e) => setRaw(write({ ...s, [k]: clamp(k, +e.target.value) }))} aria-valuetext={F[k].unit(s[k])} className="mt-2 w-full accent-gold" />
                <span className="text-[12px] text-muted">{F[k].hint}</span>
              </label>))}
          </div>
          <h3 className="mt-3 text-[13px] font-semibold">{tx('Ready scenarios')}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {presets.map(([label, v]) => <button key={label} type="button" aria-pressed={raw === write(v)} onClick={() => setRaw(write(v))} className={`btn-ghost !px-3 !py-1.5 !text-[12px] ${raw === write(v) ? 'pressed' : ''}`}>{label}</button>)}
            <button type="button" onClick={() => setRaw(write(NO_CHANGE))} className="btn-ghost !px-3 !py-1.5 !text-[12px]">{tx('Reset')}</button>
          </div>
          <p className="mt-4 text-[12px] text-muted">{tx('Nothing is saved to the records. To share a scenario, copy the page address.')}</p>
        </section>

        <div className="min-w-0 space-y-5">
          <section className="card ink flex flex-wrap items-end gap-x-12 gap-y-4 px-5 py-4" aria-live="polite">
            <div><p className="text-[12px] text-muted">{tx('Lines that will not make it')}</p><p className="mt-1 text-[48px] font-semibold leading-none tracking-[-0.04em] tabular-nums">{fmtNum(after.length, 0)}</p></div>
            <div><p className={`text-[24px] font-semibold tabular-nums ${diff > 0 ? 'text-danger' : diff < 0 ? 'text-ok' : ''}`}>{diff ? signed(diff) : tx('No change')}</p><p className="text-[12px] text-muted">{tx('against {n} lines today', { n: fmtNum(before.length, 0) })}</p></div>
            <div><p className="text-[24px] font-semibold tabular-nums">{shortUsd(total(after, (r) => r.l.usd))}</p><p className="text-[12px] text-muted">{tx('material affected')}</p></div>
            <div><p className="text-[24px] font-semibold tabular-nums">{worse}</p><p className="text-[12px] text-muted">{tx('projects get worse')}</p></div>
          </section>

          <section className="card p-4">
            <h2 className="text-[15px] font-semibold">{tx('Effect on projects')}</h2>
            <ul className="mt-3 space-y-1">
              {per.map((p) => (
                <li key={p.job} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_72px] sm:grid-cols-[210px_minmax(0,1fr)_84px] items-center gap-3 py-1 text-[13px]">
                  <span className="truncate" title={p.name}>{p.name}</span>
                  <span className="track relative h-[18px] rounded-sm" aria-hidden>
                    <span className="absolute inset-y-0 start-0 rounded-sm bg-gold" style={{ width: `${(p.a / max) * 100}%` }} />
                    <span className="absolute -inset-y-[3px] w-[3px] bg-ink" style={{ insetInlineStart: `calc(${(p.b / max) * 100}% - 1px)` }} />
                  </span>
                  <span className="text-end tabular-nums"><b className="font-semibold">{p.a}</b> <span className="text-muted">({p.b})</span></span>
                </li>))}
            </ul>
            <p className="mt-3 flex gap-5 text-[12px] text-muted"><span className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 rounded-sm bg-gold" />{tx('In the scenario')}</span><span className="flex items-center gap-1.5"><span aria-hidden className="h-3.5 w-[3px] bg-ink" />{tx('Today')}</span></p>
          </section>

          <section className="card">
            <header className="flex flex-wrap items-baseline gap-x-3 border-b border-border/70 px-4 py-3">
              <h2 className="text-[15px] font-semibold">{hit.length ? tx('Delayed by the scenario') : saved.length ? tx('Rescued by the scenario') : tx('Will not make it today')}</h2>
              <span className="text-[12px] text-muted">{tx('{n} lines', { n: fmtNum(shown.length, 0) })}</span>
            </header>
            <DataTable label={tx('Lines affected')} rows={shown.map((r) => ({ ...r.l, then: r.then }))} onOpen={(r) => setOpen(r)} empty={tx('Every line makes it')} cols={[
              c.item, c.project, c.stage, c.need,
              { key: 'then', head: tx('In the scenario'), sort: (r) => r.then, cell: (r) => (r.then < 0 ? <Pill tone="danger">{tx('{n} days short', { n: -r.then })}</Pill> : <Pill tone="ok">{tx('{n} days spare', { n: r.then })}</Pill>) },
              c.usd]} />
          </section>
        </div>
      </div>
      {open && <LineDrawer l={open} today={today} project={name(open.job)} onClose={() => setOpen(null)} />}
    </div>
  );
}
