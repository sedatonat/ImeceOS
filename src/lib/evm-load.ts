import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { leafRows, loadCost, thisMonth } from './finance';
import { evm, evmTotal, evmFlags, type Evm } from './evm';
import { tx } from './tx';

export type EvmRow = Evm & { code: string; name: string; pct: number | null; start: string | null; end: string | null; curve: string; planned: boolean };

/** Earned value per WPS leaf from the cost engine: BAC = revised budget, AC = actual, % complete / planned months / curve from fin_forecast. */
export async function loadEvm(s: SupabaseClient, pid: string, cur?: string | null, asOf = thisMonth()) {
  const d = await loadCost(s, pid, null, cur);
  const rows: EvmRow[] = leafRows(d).filter((r) => r.rb || r.act).map((r) => {
    const f = r.fc; const pct = f?.pct_complete === null || f?.pct_complete === undefined ? null : Number(f.pct_complete);
    const x = evm({ bac: r.rb, ac: r.act, pct, start: f?.start_month ?? null, end: f?.end_month ?? null, curve: f?.curve, asOf });
    return { ...x, code: r.code, name: r.name, pct, start: f?.start_month ?? null, end: f?.end_month ?? null, curve: f?.curve ?? 'linear', planned: !!(f?.start_month && f?.end_month) };
  });
  return { rows, total: evmTotal(rows), cur: d.cur, asOf };
}

export async function evmThresholds(s: SupabaseClient, pid: string) {
  const { data, error } = await s.from('fin_settings').select('evm_cpi_alert, evm_spi_alert').eq('project_id', pid).maybeSingle();
  // Before 0085 is applied the columns do not exist: fall back to the defaults.
  return { cpi: !error && data?.evm_cpi_alert != null ? Number(data.evm_cpi_alert) : 0.9, spi: !error && data?.evm_spi_alert != null ? Number(data.evm_spi_alert) : 0.9 };
}

/** Alert centre: WPS rows with CPI below the project threshold. Only projects that report % complete are loaded. */
export async function evmAlerts(s: SupabaseClient): Promise<Alert[]> {
  const rows: { label: string; sub?: string; href: string }[] = [];
  try {
    const { data: fc } = await s.from('fin_forecast').select('project_id').not('pct_complete', 'is', null).limit(5000);
    const pids = Array.from(new Set((fc ?? []).map((x: any) => x.project_id))).slice(0, 20);
    const { data: prj } = pids.length ? await s.from('projects').select('id, job_no').in('id', pids) : { data: [] as any[] };
    for (const pid of pids) {
      const [{ rows: ev }, th] = await Promise.all([loadEvm(s, pid), evmThresholds(s, pid)]);
      const job = (prj ?? []).find((p: any) => p.id === pid)?.job_no ?? '';
      for (const r of ev) if (evmFlags(r, th.cpi, th.spi).cpi) rows.push({ label: `${job} · ${r.code}`, sub: tx('CPI {c} below {t} · CV {v}', { c: r.cpi!.toFixed(2), t: th.cpi.toFixed(2), v: Math.round(r.cv ?? 0).toLocaleString() }), href: `/app/cost/earned-value?p=${pid}` });
    }
  } catch { /* the alert centre must not break on cost data */ }
  return [{ key: 'evm-cpi', group: tx('Cost'), level: 'r', title: tx('Cost code over-running (CPI below threshold)'), owner: tx('Cost controller · project manager'), why: tx('Earned value is below actual cost: check the % complete, the actuals and the forecast.'), rows }];
}
