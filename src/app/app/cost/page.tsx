import Link from 'next/link';
import { FileSignature, Receipt, Target, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { COST_TYPES, METHODS, loadCost, resolveCur, loadProjects, rollup, totals, type Row } from '@/lib/finance';
import { CostNav, Help, N0, Nz, P0, ProjectBar } from './nav';
import { tx, L } from '@/lib/tx';

type Col = { k: keyof Row | 'cpct' | 'apct' | 'buy'; l: string; letter?: string; tip: string; strong?: boolean; tone?: (r: Row) => string };
const ALL: Col[] = L([
  { k: 'ob', l: 'Original budget', letter: 'A', tip: 'Initial amount on budget lines' },
  { k: 'bc', l: 'Budget change', letter: 'B', tip: 'Approved budget changes (BCH): transfer, contingency, scope' },
  { k: 'aco', l: 'Approved client chg.', letter: 'C', tip: 'Cost budget of approved client changes (PCO)' },
  { k: 'rb', l: 'Revised budget', letter: 'D', tip: 'A + B + C', strong: true },
  { k: 'pbc', l: 'Pending budget chg.', letter: 'E', tip: 'BCH pending approval + PCO budget submitted to client' },
  { k: 'pb', l: 'Projected budget', letter: 'F', tip: 'D + E', strong: true },
  { k: 'com', l: 'Commitment', letter: 'G', tip: 'Approved order and contract lines + approved commitment changes (CCO)' },
  { k: 'dc', l: 'Direct cost', letter: 'H', tip: 'Approved cost without contract: payroll, expense, cash, internal hire' },
  { k: 'pcc', l: 'Pending cost chg.', letter: 'I', tip: 'Orders pending approval + CCO pending approval' },
  { k: 'pc', l: 'Projected cost', letter: 'J', tip: 'G + H + I', strong: true },
  { k: 'act', l: 'Actual', letter: 'K', tip: 'Approved invoices + last approved subcontractor progress payment (cumulative) + approved direct cost' },
  { k: 'ftc', l: 'To complete (FTC)', letter: 'L', tip: 'Remaining cost by forecast method (Forecast tab)' },
  { k: 'eac', l: 'EAC', letter: 'M', tip: 'J + L · cost at completion', strong: true },
  { k: 'over', l: 'Projected over / under', letter: 'N', tip: 'F − M · negative = overrun', strong: true, tone: (r) => (r.over < -0.5 ? 'text-danger' : r.over > 0.5 ? 'text-ok' : '') },
  { k: 'cpct', l: 'Committed %', tip: 'G ÷ D' },
  { k: 'apct', l: 'Completion %', tip: 'K ÷ M (cost/cost)' },
]);
const VIEWS: Record<string, { l: string; cols: Col['k'][] }> = L({
  std: { l: 'Standard (Procore)', cols: ['ob', 'bc', 'aco', 'rb', 'pbc', 'pb', 'com', 'dc', 'pcc', 'pc', 'act', 'ftc', 'eac', 'over'] },
  ozet: { l: 'Summary', cols: ['rb', 'pc', 'cpct', 'act', 'apct', 'eac', 'over'] },
  buy: { l: 'Procurement savings', cols: ['rb', 'com', 'cpct', 'buy', 'eac', 'over'] },
});

// '(WPS yok)' is the stored marker for rows without a WPS code.
const wps = (c: string) => (c === '(WPS yok)' ? tx('(no WPS)') : c);

export default async function Maliyet({ searchParams }: { searchParams: { p?: string; d?: string; ct?: string; v?: string; pb?: string; kur?: string } }) {
  const { supabase } = await requireActive();
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const d = await loadCost(supabase, pid, searchParams.ct || null, C.cur);
  const rows = rollup(d, Math.max(1, Number(searchParams.d ?? 9)));
  const T = totals(rollup(d));
  const v = VIEWS[searchParams.v ?? 'std'] ? searchParams.v ?? 'std' : 'std';
  const cols: Col[] = VIEWS[v].cols.map((k) => k === 'buy' ? { k: 'buy', l: tx('Procurement savings'), tip: tx('D − G: left from budget to commitment (a gain where purchasing is complete)') } : ALL.find((c) => c.k === k)!);
  const val = (r: Row | typeof T, k: Col['k']) => k === 'cpct' ? (r.rb ? r.com / r.rb : null) : k === 'apct' ? (r.eac ? r.act / r.eac : null) : k === 'buy' ? r.rb - r.com : (r as any)[k] as number;
  const fmt = (k: Col['k'], x: number | null) => (k === 'cpct' || k === 'apct' ? P0(x) : Nz(x));
  const q = (extra: Record<string, string>) => `/app/cost?${new URLSearchParams({ p: pid, ...(searchParams.d ? { d: searchParams.d } : {}), ...(searchParams.ct ? { ct: searchParams.ct } : {}), ...(searchParams.pb ? { pb: searchParams.pb } : {}), v, ...extra })}`;
  return (
    <div>
      <PageHead title={tx('Cost report')} kicker={tx('WPS × original → revised → projected budget · commitment · actual · FTC · EAC · over/under · {cur}', { cur: d.cur })}>
        <a href={`/app/cost/forecast?p=${pid}`} className="btn-ghost">{tx('Update forecast')}</a>
        <a href={`/app/cost/changes?p=${pid}`} className="btn-ghost">{tx('Changes')}</a>
      </PageHead>
      <CostNav at="/app/cost" p={pid} pb={C.pb} kur={C.kur} />
      <div className="space-y-4 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} keep={{ v }} cur={C}>
          <select name="d" defaultValue={searchParams.d ?? '9'} className="input !w-36"><option value="1">{tx('Level 1')}</option><option value="2">{tx('2 levels')}</option><option value="3">{tx('3 levels')}</option><option value="9">{tx('All levels')}</option></select>
          <select name="ct" defaultValue={searchParams.ct ?? ''} className="input !w-40"><option value="">{tx('All cost types')}</option>{COST_TYPES.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</select>
        </ProjectBar>
        {C.cur !== d.cur && <p className="card border-warn/40 p-3 text-[13px] text-warn">{C.cur} {tx('has no rate entered; amounts are shown in TRY. Definitions → Exchange rates.')}</p>}
        <StatGrid cols={5}>
          <Stat label={tx('Revised budget (D)')} value={N0(T.rb)} icon={Wallet} sub={T.pbc ? tx('Pending change {pbc}', { pbc: N0(T.pbc) }) : tx('Original {ob}', { ob: N0(T.ob) })} />
          <Stat label={tx('Commitment (G)')} value={N0(T.com)} icon={FileSignature} sub={T.rb ? tx('{a} of budget', { a: P0(T.com / T.rb) }) : undefined} bar={T.rb ? { v: T.com, max: T.rb, tone: T.com > T.rb ? 'danger' : 'gold' } : undefined} />
          <Stat label={tx('Actual (K)')} value={N0(T.act)} icon={Receipt} sub={T.eac ? tx('Completion {a}', { a: P0(T.act / T.eac) }) : undefined} bar={T.eac ? { v: T.act, max: T.eac, tone: 'info' } : undefined} />
          <Stat label={tx('EAC (M)')} value={N0(T.eac)} icon={Target} tone={T.eac > T.pb ? 'warn' : undefined} sub={`FTC ${N0(T.ftc)}`} />
          <Stat label={tx('Projected over / under (N)')} value={N0(T.over)} icon={T.over < 0 ? TrendingDown : TrendingUp} tone={T.over < -0.5 ? 'danger' : 'ok'} sub={T.pb ? tx('{a} vs projected budget', { a: P0(T.over / T.pb) }) : undefined} />
        </StatGrid>

        {rows.length > 0 && (
          <Section title={tx('Budget use by WPS')} sub={tx('Dark: actual · light: projected cost · white line: projected budget · red line: EAC over budget')} pad={false}>
            <div className="divide-y divide-border/60">{rows.filter((r) => r.depth === 0).slice(0, 16).map((r) => { const mx = Math.max(r.pb, r.eac, r.pc, 1); return (
              <Link key={r.code} href={`/app/cost/wps/${encodeURIComponent(r.code)}?p=${pid}`} className="grid grid-cols-[minmax(0,190px)_1fr_120px] items-center gap-3 px-4 py-2 text-[12px] hover:bg-surface-2/60">
                <span className="truncate"><span className="code text-gold">{wps(r.code)}</span> {r.name}</span>
                <span className="relative h-3.5 rounded bg-surface-2">
                  <span className="absolute inset-y-0 start-0 rounded bg-gold/30" style={{ width: `${(r.pc / mx) * 100}%` }} />
                  <span className="absolute inset-y-0 start-0 rounded bg-gold" style={{ width: `${(r.act / mx) * 100}%` }} />
                  <span className="absolute -inset-y-0.5 w-0.5 bg-ink" style={{ left: `${(r.pb / mx) * 100}%` }} title={tx('Projected budget')} />
                  {r.eac > r.pb + 0.5 && <span className="absolute -inset-y-0.5 w-0.5 bg-danger" style={{ left: `${(r.eac / mx) * 100}%` }} title="EAC" />}
                </span>
                <span className={`text-end tabular-nums ${r.over < -0.5 ? 'text-danger' : 'text-muted'}`}>{N0(r.over)}</span>
              </Link>); })}</div>
          </Section>)}

        <div className="flex flex-wrap items-center gap-1">
          <span className="me-1 text-[12px] text-muted">{tx('View:')}</span>
          {Object.entries(VIEWS).map(([k, x]) => <Link key={k} href={q({ v: k })} className={`rounded-full border px-3 py-1 text-[12px] ${k === v ? 'border-gold bg-gold/10 text-ink' : 'border-border text-muted hover:text-ink'}`}>{x.l}</Link>)}
          <a href={`/app/cost/general?p=${pid}`} className="ms-auto text-[12px] text-gold hover:underline">{tx('S-curve and WIP → Overview')}</a>
        </div>
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th className="sticky start-0 z-10 bg-surface">WPS</th><th>{tx('Name')}</th>{cols.map((c) => <th key={c.k} className="whitespace-nowrap text-end" title={c.tip}>{c.letter && <span className="me-1 font-mono text-[10px] text-gold">{c.letter}</span>}{c.l}</th>)}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.code} className={r.depth === 0 ? 'font-semibold' : ''}>
                <td className="sticky start-0 z-10 bg-surface font-mono text-[12px]" style={{ paddingLeft: 8 + r.depth * 14 }}><Link href={`/app/cost/wps/${encodeURIComponent(r.code)}?p=${pid}`} className="hover:text-gold">{wps(r.code)}</Link></td>
                <td className="whitespace-nowrap">{r.name}{r.method && r.method !== 'auto' && <span className="ms-1.5 rounded bg-surface-2 px-1 text-[10px] font-normal text-muted" title={tx('Forecast method')}>{METHODS.find((m) => m[0] === r.method)?.[1] ?? r.method}</span>}</td>
                {cols.map((c) => <td key={c.k} className={`text-end tabular-nums ${c.strong ? 'bg-surface-2/40' : ''} ${c.tone?.(r) ?? ''}`}>{fmt(c.k, val(r, c.k))}</td>)}
              </tr>))}</tbody>
            {rows.length > 0 && <tfoot><tr className="border-t-2 border-border font-semibold"><td className="sticky start-0 bg-surface">{tx('Total')}</td><td />{cols.map((c) => <td key={c.k} className={`text-end tabular-nums ${c.k === 'over' && T.over < -0.5 ? 'text-danger' : ''}`}>{fmt(c.k, val(T as any, c.k))}</td>)}</tr></tfoot>}
          </table>
          {!rows.length && <Empty title={tx('No budget or commitment')} text={tx('Enter WPS lines for this project on the Budget tab.')} action={<a href={`/app/cost/budget?p=${pid}`} className="btn-gold">{tx('Enter budget')}</a>} />}
        </div>
        <Help>
          <p>{tx('The column chain is Procore\'s Standard Budget view adapted to WPS. The contract side (A–F) shows what the budget is, the spend side (G–M) shows where the money is committed; N is the difference of the two.')}</p>
          <p><b>{tx('Actual')}</b>{tx(': for contracts with progress payments, the cumulative work of the last approved progress payment (its invoice is not double counted), for others approved invoices, plus approved direct cost. Amounts are converted to the selected currency (project, company reporting or TRY) at the latest rate (Definitions → Exchange rates).')}</p>
          <p>{tx('Clicking a WPS code opens all source records of that node (budget line, BCH, PCO, order, CCO, invoice, progress payment, direct cost, forecast).')}</p>
        </Help>
      </div>
    </div>
  );
}
