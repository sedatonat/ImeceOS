import { canWrite } from '@/lib/rights';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Section, Stat, StatGrid, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum, pctText } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { loadProjects, resolveCur, thisMonth } from '@/lib/finance';
import { loadEvm, evmThresholds } from '@/lib/evm-load';
import { evmFlags } from '@/lib/evm';
import { Help, N0, ProjectBar } from '../nav';
import { saveEvmThresholds } from './actions';
import { tx } from '@/lib/tx';

const I = (v: number | null) => (v === null ? '—' : fmtNum(v, 2));
const A = (v: number | null) => (v === null ? '—' : N0(v));

/** Earned value per cost code / WPS: BAC, PV, EV, AC, CPI, SPI, CV, SV, EAC, ETC, TCPI. Alert when CPI is below the project threshold. */
export default async function EarnedValue(props: { searchParams: Promise<{ p?: string; pb?: string; m?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['fin_settings']);
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  if (!pid) return <div className="p-4 sm:p-6 text-sm text-muted">{tx('No projects.')}</div>;
  const C = await resolveCur(supabase, pid, searchParams.pb, null);
  const asOf = /^\d{4}-\d{2}$/.test(searchParams.m ?? '') ? searchParams.m! : thisMonth();
  const [{ rows, total: T }, th] = await Promise.all([loadEvm(supabase, pid, C.cur, asOf), evmThresholds(supabase, pid)]);
  const tone = (v: number | null, min: number) => (v === null ? 'text-muted' : v < min ? 'font-semibold text-danger' : v < 1 ? 'text-warn' : 'text-ok');
  const flagged = rows.filter((r) => evmFlags(r, th.cpi, th.spi).cpi);
  const noPct = rows.filter((r) => r.pct === null).length, noPlan = rows.filter((r) => !r.planned).length;
  return (
    <div>
      <PageHead title={tx('Earned value')} kicker={tx('Per cost code / WPS · BAC, PV, EV, AC · CPI, SPI · EAC, ETC, TCPI · status month {m}', { m: asOf })} />
      <div className="space-y-4 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} cur={C}>
          <input name="m" type="month" defaultValue={asOf} className="input !w-40 font-mono" />
        </ProjectBar>
        <Help>{tx('BAC = revised budget. AC = actual cost (approved invoices, progress payments, direct costs). EV = BAC × % complete entered on the Forecast screen. PV = BAC spread over the planned start / finish months of the forecast with its curve (linear when none); this is the current plan, not a frozen baseline. Rows without % complete have no EV; rows without planned months have no PV.')}</Help>
        <StatGrid cols={4}>
          <Stat label={tx('CPI (cost performance)')} value={I(T.cpi)} tone={T.cpi === null ? undefined : T.cpi < th.cpi ? 'danger' : T.cpi < 1 ? 'warn' : 'ok'} sub={tx('EV {ev} / AC {ac}', { ev: A(T.ev), ac: A(T.ac) })} />
          <Stat label={tx('SPI (schedule performance)')} value={I(T.spi)} tone={T.spi === null ? undefined : T.spi < th.spi ? 'danger' : T.spi < 1 ? 'warn' : 'ok'} sub={tx('EV {ev} / PV {pv}', { ev: A(T.ev), pv: A(T.pv) })} />
          <Stat label={tx('EAC (CPI method)')} value={A(T.eac)} sub={tx('BAC {bac} · ETC {etc}', { bac: A(T.bac), etc: A(T.etc) })} />
          <Stat label={tx('Cost codes below CPI {t}', { t: fmtNum(th.cpi, 2) })} value={flagged.length} tone={flagged.length ? 'danger' : 'ok'} sub={tx('{a} without % complete · {b} without planned months', { a: noPct, b: noPlan })} />
        </StatGrid>
        <Section title={tx('Per cost code')} sub={`${C.cur}`} pad={false}>
          <div className="overflow-x-auto">
            <table className="tbl min-w-full text-[12px]"><thead><tr><th>WPS</th><th className="num">{tx('% complete')}</th><th className="num">BAC</th><th className="num">PV</th><th className="num">EV</th><th className="num">AC</th><th className="num">CV</th><th className="num">SV</th><th className="num">CPI</th><th className="num">SPI</th><th className="num">EAC</th><th className="num">ETC</th><th className="num">TCPI</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.code}>
                  <td><span className="code">{r.code}</span> <span className="text-muted">{r.name}</span>{!r.planned && <span className="ms-1 text-[10px] text-muted">{tx('(no planned months)')}</span>}</td>
                  <td className="num">{r.pct === null ? '—' : pctText(fmtNum(r.pct, 0))}</td>
                  <td className="num">{A(r.bac)}</td><td className="num">{A(r.pv)}</td><td className="num">{A(r.ev)}</td><td className="num">{A(r.ac)}</td>
                  <td className={`num ${r.cv !== null && r.cv < 0 ? 'text-danger' : ''}`}>{A(r.cv)}</td><td className={`num ${r.sv !== null && r.sv < 0 ? 'text-warn' : ''}`}>{A(r.sv)}</td>
                  <td className={`num ${tone(r.cpi, th.cpi)}`}>{I(r.cpi)}</td><td className={`num ${tone(r.spi, th.spi)}`}>{I(r.spi)}</td>
                  <td className="num">{A(r.eac)}</td><td className="num">{A(r.etc)}</td><td className={`num ${r.tcpi !== null && r.tcpi > 1.1 ? 'text-danger' : ''}`}>{I(r.tcpi)}</td>
                </tr>))}
                {rows.length > 0 && <tr className="font-semibold"><td>{tx('Total')}</td><td /><td className="num">{A(T.bac)}</td><td className="num">{A(T.pv)}</td><td className="num">{A(T.ev)}</td><td className="num">{A(T.ac)}</td><td className="num">{A(T.cv)}</td><td className="num">{A(T.sv)}</td><td className={`num ${tone(T.cpi, th.cpi)}`}>{I(T.cpi)}</td><td className={`num ${tone(T.spi, th.spi)}`}>{I(T.spi)}</td><td className="num">{A(T.eac)}</td><td className="num">{A(T.etc)}</td><td className="num">{I(T.tcpi)}</td></tr>}
              </tbody></table>
            {!rows.length && <Empty title={tx('No budget or actual cost for this project')} />}
          </div>
        </Section>
        <Section title={tx('Alert thresholds')} sub={tx('A cost code with CPI below the threshold appears in the alert centre.')}>
          <May write={may('fin_settings')}><form action={saveEvmThresholds} className="flex flex-wrap items-end gap-2 text-[12px] text-muted">
            <input type="hidden" name="project_id" value={pid} />
            <label>{tx('CPI alert below')}<input name="evm_cpi_alert" inputMode="decimal" defaultValue={numberInput(th.cpi)} className="input mt-1 !w-28" /></label>
            <label>{tx('SPI alert below')}<input name="evm_spi_alert" inputMode="decimal" defaultValue={numberInput(th.spi)} className="input mt-1 !w-28" /></label>
            <button className="btn-ghost">{tx('Save')}</button>
            {flagged.length > 0 && <Pill tone="danger">{tx('{n} cost codes over-running', { n: flagged.length })}</Pill>}
          </form></May>
        </Section>
      </div>
    </div>
  );
}
