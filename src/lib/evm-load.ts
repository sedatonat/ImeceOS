import { fmtMoney } from './format';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { leafRows, loadCost, loadEvmCosts, thisMonth, type CostData } from './finance';
import { evm, evmTotal, evmFlags, type Evm } from './evm';
import { tx } from './tx';

export type EvmRow = Evm & { code: string; name: string; pct: number | null; start: string | null; end: string | null; curve: string; planned: boolean };

/** Earned value per WPS leaf from the cost engine: BAC = revised budget, AC = actual, % complete / planned months / curve from fin_forecast. */
export async function loadEvm(s: SupabaseClient, pid: string, cur?: string | null, asOf = thisMonth()) {
  return evmOf(await loadCost(s, pid, null, cur), asOf);
}

function evmOf(d: CostData, asOf = thisMonth()) {
  const rows: EvmRow[] = leafRows(d).filter((r) => r.rb || r.act).map((r) => {
    const f = r.fc; const pct = f?.pct_complete === null || f?.pct_complete === undefined ? null : Number(f.pct_complete);
    const x = evm({ bac: r.rb, ac: r.act, pct, start: f?.start_month ?? null, end: f?.end_month ?? null, curve: f?.curve, asOf });
    return { ...x, code: r.code, name: r.name, pct, start: f?.start_month ?? null, end: f?.end_month ?? null, curve: f?.curve ?? 'linear', planned: !!(f?.start_month && f?.end_month) };
  });
  return { rows, total: evmTotal(rows), cur: d.cur, asOf };
}

export async function evmThresholds(s: SupabaseClient, pid: string) {
  const { data, error } = await s.from('fin_settings').select('evm_cpi_alert, evm_spi_alert').eq('project_id', pid).maybeSingle();
  return thresholds(error ? null : data);
}

const thresholds = (d?: { evm_cpi_alert: any; evm_spi_alert: any } | null) =>
  // Before 0085 is applied the columns do not exist: fall back to the defaults.
  ({ cpi: d?.evm_cpi_alert != null ? Number(d.evm_cpi_alert) : 0.9, spi: d?.evm_spi_alert != null ? Number(d.evm_spi_alert) : 0.9 });

/** Alert centre: WPS rows with CPI below the project threshold. Only projects that report % complete are loaded. */
export async function evmAlerts(s: SupabaseClient): Promise<Alert[]> {
  const rows: { label: string; sub?: string; href: string }[] = [];
  try {
    const { data: fc } = await s.from('fin_forecast').select('project_id').not('pct_complete', 'is', null).limit(5000);
    const pids = Array.from(new Set((fc ?? []).map((x: any) => x.project_id))).slice(0, 20);
    const [costs, { data: prj }, { data: set }] = pids.length ? await Promise.all([
      loadEvmCosts(s, pids), s.from('projects').select('id, job_no').in('id', pids), s.from('fin_settings').select('project_id, evm_cpi_alert, evm_spi_alert').in('project_id', pids),
    ]) : [new Map<string, CostData>(), { data: [] as any[] }, { data: [] as any[] }];
    for (const pid of pids) {
      const { rows: ev } = evmOf(costs.get(pid)!), th = thresholds((set ?? []).find((x: any) => x.project_id === pid));
      const job = (prj ?? []).find((p: any) => p.id === pid)?.job_no ?? '';
      for (const r of ev) if (evmFlags(r, th.cpi, th.spi).cpi) rows.push({ label: `${job} · ${r.code}`, sub: tx('CPI {c} below {t} · CV {v}', { c: r.cpi!.toFixed(2), t: th.cpi.toFixed(2), v: fmtMoney(r.cv ?? 0) }), href: `/app/cost/earned-value?p=${pid}` });
    }
  } catch { /* the alert centre must not break on cost data */ }
  return [{ key: 'evm-cpi', group: tx('Cost'), level: 'r', title: tx('Cost code over-running (CPI below threshold)'), owner: tx('Cost controller · project manager'), why: tx('Earned value is below actual cost: check the % complete, the actuals and the forecast.'), rows }];
}
