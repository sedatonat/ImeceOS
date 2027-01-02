'use client';
import { PageTitle } from './PageTitle';
import { SiteLinks } from '@/components/SiteLinks';
import { DataTable, LineDrawer, lineCols, ProjectSelect, useLines, useUrlState } from './parts';
import { Stat, StatGrid } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { shortUsd, STATION, STATIONS, total, type ProjectName, type Station, type SupplyLine } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';

const MAX_R = 25, BOX = 60;

/** Circle sized by the number of lines; the orange arc is the share that is late or will be late. */
function StationMark({ n, bad, max }: { n: number; bad: number; max: number }) {
  const r = n ? 10 + (MAX_R - 10) * Math.sqrt(n / max) : 5, ring = r - 3.5, round = 2 * Math.PI * ring;
  return (
    <svg width={BOX} height={BOX} viewBox={`0 0 ${BOX} ${BOX}`} aria-hidden className="relative">
      <circle cx={BOX / 2} cy={BOX / 2} r={r} className="fill-surface stroke-ink" strokeWidth={n ? 2.5 : 2} />
      {bad > 0 && <circle cx={BOX / 2} cy={BOX / 2} r={ring} fill="none" className="stroke-gold" strokeWidth={4.5} strokeDasharray={`${(bad / n) * round} ${round}`} transform={`rotate(-90 ${BOX / 2} ${BOX / 2})`} />}
      {n > 0 && <text x={BOX / 2} y={BOX / 2 + 4} textAnchor="middle" className="fill-ink font-semibold tabular-nums" fontSize={r > 14 ? 13 : 11}>{n}</text>}
    </svg>
  );
}

export default function MetroLine({ lines, projects, today }: { lines: SupplyLine[]; projects: ProjectName[]; today: string }) {
  const [project, setProject] = useUrlState('project');
  const [pick, setPick] = useUrlState('at', 'shipped'); // "station" or "station@project"
  const [station, at] = pick.split('@') as [Station, string | undefined];
  const { name, urgent, open, setOpen } = useLines(lines, projects);
  const shownProjects = project ? projects.filter((p) => p.job === project) : projects;
  const inView = project ? urgent.filter((l) => l.job === project) : urgent;
  const openLines = inView.filter((l) => l.open), late = openLines.filter((l) => l.late), risk = openLines.filter((l) => l.risk);
  const cells = new Map<string, SupplyLine[]>();
  for (const l of lines) { const k = `${l.station}@${l.job}`; const c = cells.get(k); if (c) c.push(l); else cells.set(k, [l]); }
  const max = Math.max(1, ...shownProjects.flatMap((p) => STATIONS.map((s) => cells.get(`${s}@${p.job}`)?.length ?? 0)));
  const list = at ? cells.get(pick)?.slice().sort((a, b) => urgent.indexOf(a) - urgent.indexOf(b)) ?? [] : inView.filter((l) => l.station === station);
  const c = lineCols(name);
  const choose = (k: string) => setPick(k);
  return (
    <div>
      <PageTitle title={tx('Metro line')} sub={tx('Where in the chain is material piling up?')}>
        <ProjectSelect projects={projects} value={project} onChange={(v) => { setProject(v); if (at) setPick(station); }} />
        <SiteLinks />
      </PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Open lines')} value={fmtNum(openLines.length, 0)} sub={tx('from requisition to warehouse gate')} />
          <Stat label={tx('Past the need date')} value={fmtNum(late.length, 0)} tone={late.length ? 'danger' : 'ok'} sub={shortUsd(total(late, (l) => l.usd))} />
          <Stat label={tx('Will not make it')} value={fmtNum(risk.length, 0)} tone={risk.length ? 'warn' : 'ok'} sub={shortUsd(total(risk, (l) => l.usd))} />
          <Stat label={tx('Value on the way')} value={shortUsd(total(openLines, (l) => l.usd))} sub={tx('estimated amount of open lines')} />
        </StatGrid>

        <section className="card p-4" aria-label={tx('Lines by project and stage')}>
          <div className="overflow-x-auto">
            <div className="grid min-w-[900px] grid-cols-[minmax(150px,240px)_repeat(8,minmax(88px,1fr))]">
              <span />
              {STATIONS.map((s) => {
                const n = inView.filter((l) => l.station === s).length, on = station === s && !at;
                return (
                  <button key={s} type="button" onClick={() => choose(s)} aria-pressed={on} className={`mx-0.5 rounded-lg px-1 py-2 text-center ${on ? 'pressed' : 'hover:bg-surface-2/60'}`}>
                    <span className="block text-[13px] font-semibold leading-tight">{STATION[s]}</span>
                    <span className="block text-[12px] text-muted">{tx('{n} lines', { n: fmtNum(n, 0) })}</span>
                  </button>);
              })}
              {shownProjects.map((p) => (
                <div key={p.job} className="contents">
                  <div className="flex min-w-0 flex-col justify-center pe-3">
                    <span className="truncate text-[13px] font-medium" title={p.name}>{p.name}</span><span className="text-[12px] text-muted">{p.job}</span>
                  </div>
                  {STATIONS.map((s, i) => {
                    const k = `${s}@${p.job}`, xs = cells.get(k) ?? [], nLate = xs.filter((l) => l.late).length, nRisk = xs.filter((l) => l.risk).length;
                    const text = `${p.name} · ${STATION[s]}: ${tx('{n} lines', { n: xs.length })}, ${tx('{n} overdue', { n: nLate })}, ${tx('{n} will be late', { n: nRisk })}`;
                    return (
                      <button key={s} type="button" disabled={!xs.length} onClick={() => choose(k)} aria-pressed={pick === k} aria-label={text} title={text} className={`relative mx-0.5 flex h-[62px] items-center justify-center rounded-lg ${pick === k ? 'pressed' : xs.length ? 'hover:bg-surface-2/60' : ''}`}>
                        <span aria-hidden className="absolute top-1/2 h-[5px] -translate-y-1/2 bg-ink" style={{ left: i === 0 ? '50%' : -2, right: i === STATIONS.length - 1 ? '50%' : -2 }} />
                        <StationMark n={xs.length} bad={nLate + nRisk} max={max} />
                      </button>);
                  })}
                </div>))}
            </div>
          </div>
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
            <span className="flex items-center gap-1.5"><span aria-hidden className="h-3 w-3 rounded-full border-2 border-ink" />{tx('Size: number of lines waiting')}</span>
            <span className="flex items-center gap-1.5"><span aria-hidden className="h-1.5 w-4 rounded-full bg-gold" />{tx('Share that is late or will be late')}</span>
            <span>{tx('Click a station or a heading to change the list below.')}</span>
          </p>
        </section>

        <section className="card">
          <header className="flex flex-wrap items-baseline gap-x-3 border-b border-border/70 px-4 py-3">
            <h2 className="text-[15px] font-semibold">{at ? `${name(at)} · ${STATION[station]}` : STATION[station]}</h2>
            <span className="text-[12px] text-muted">{tx('{n} lines', { n: fmtNum(list.length, 0) })}, {tx('most urgent first')}</span>
          </header>
          <DataTable key={pick} label={STATION[station]} rows={list} onOpen={setOpen} empty={tx('No lines at this station')} cols={[c.item, c.project, c.need, c.state, c.vendor, c.buyer, c.usd]} />
        </section>
      </div>
      {open && <LineDrawer l={open} today={today} project={name(open.job)} onClose={() => setOpen(null)} />}
    </div>
  );
}
