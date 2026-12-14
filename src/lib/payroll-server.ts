// Payroll run calculation: reads from the database, runs the pure engine (payroll.ts) and writes the lines.
// Runs with the user's session: row rules (payroll.runs.calculate, payroll.pay.view) apply.
import type { SupabaseClient } from '@supabase/supabase-js';
import { grossToNet, netToGross, periodDays, periodEnd, pickParams, r2, toParams, type PayResult } from './payroll';
import { tx } from './tx';
import { fetchAll } from './fetch-all';

export type LineInput = { overtime_hours: number; additions: number; deductions: number; advances: number; days?: number | null; missing_days_reason?: string | null };

export async function loadParamsFor(s: SupabaseClient, onDate: string) {
  const { data } = await s.from('pr_params').select('*').lte('valid_from', onDate).order('valid_from', { ascending: false }).limit(20);
  return pickParams((data ?? []) as any[], onDate) ?? null;
}

/** Each employee's pay card valid at the end of the period. */
export async function payCards(s: SupabaseClient, onDate: string) {
  const { data, error } = await fetchAll(() => s.from('hr_employee_pay').select('*').lte('valid_from', onDate).order('valid_from', { ascending: false }));
  if (error) throw new Error(error.message); // a partial list must never reach the recalculation
  const m = new Map<string, any>();
  for (const r of data ?? []) if (!m.has(r.employee_id)) m.set(r.employee_id, r);
  return m;
}

export async function calculateRun(s: SupabaseClient, runId: string): Promise<{ ok: true; n: number } | { ok: false; error: string }> {
  const { data: run } = await s.from('pr_runs').select('*').eq('id', runId).maybeSingle();
  if (!run) return { ok: false, error: tx('Period not found, or you do not have access.') };
  if (run.status === 'approved') return { ok: false, error: tx('An approved payroll cannot be recalculated.') };
  const end = periodEnd(run.period), start = run.period + '-01', year = run.period.slice(0, 4), month = Number(run.period.slice(5, 7));
  const prow = await loadParamsFor(s, end);
  if (!prow) return { ok: false, error: tx('No payroll parameters for {period} (Payroll › Parameters).', { period: run.period }) };
  const P = toParams(prow);
  const [{ data: settings }, { data: emps, error: empErr }, cards, { data: old, error: oldErr }, { data: prev, error: prevErr }] = await Promise.all([
    s.from('pr_settings').select('*').maybeSingle(),
    fetchAll(() => s.from('hr_employees').select('id, start_date, end_date').lte('start_date', end).or(`end_date.is.null,end_date.gte.${start}`)),
    payCards(s, end),
    fetchAll(() => s.from('pr_lines').select('employee_id, overtime_hours, additions, deductions, advances, days, missing_days_reason, detail').eq('run_id', runId)),
    fetchAll(() => s.from('pr_lines').select('employee_id, cum_tax_base, cum_mw_base, pr_runs!inner(period, status)').eq('pr_runs.status', 'approved').gte('pr_runs.period', `${year}-01`).lt('pr_runs.period', run.period)),
  ]);
  // The lines are deleted and rewritten below, so any failed read must stop here.
  const readErr = empErr ?? oldErr ?? prevErr;
  if (readErr) return { ok: false, error: readErr.message };
  if (!cards.size) return { ok: false, error: tx('No employee has a pay card (Payroll › Employee pay card), or you may not view pay.') };
  // Cumulative tax base from earlier approved months: the latest month's value.
  const cum = new Map<string, { tax: number; mw: number; period: string }>();
  for (const l of (prev ?? []) as any[]) {
    const p = l.pr_runs?.period as string;
    const c = cum.get(l.employee_id);
    if (!c || p > c.period) cum.set(l.employee_id, { tax: Number(l.cum_tax_base), mw: Number(l.cum_mw_base), period: p });
  }
  const inputs = new Map<string, any>((old ?? []).map((l: any) => [l.employee_id, l]));
  const lines: any[] = [];
  for (const e of emps ?? []) {
    const card = cards.get(e.id);
    if (!card) continue;
    const inp = inputs.get(e.id);
    const auto = periodDays(run.period, e.start_date, e.end_date);
    const days = inp?.detail?.days_manual ? Number(inp.days) : auto;
    if (days <= 0 && !inp) continue;
    const base = {
      month, days, prevCumTaxBase: cum.get(e.id)?.tax ?? 0, prevCumMwBase: cum.get(e.id)?.mw,
      overtimeHours: Number(inp?.overtime_hours ?? 0), overtimeFactor: Number(settings?.overtime_factor ?? 1.5), monthlyHours: Number(settings?.monthly_hours ?? 225),
      additions: Number(inp?.additions ?? 0), deductions: Number(inp?.deductions ?? 0), advances: Number(inp?.advances ?? 0),
    };
    // For a net-wage card: find the gross that yields the full-month net, then calculate with days and extras.
    const gross = card.wage_kind === 'net' ? netToGross(Number(card.wage), { month, prevCumTaxBase: base.prevCumTaxBase, prevCumMwBase: base.prevCumMwBase }, P).gross : Number(card.wage);
    const r: PayResult = grossToNet({ ...base, gross }, P);
    const sd = e.start_date >= start ? Number(e.start_date.slice(8, 10)) : null;
    const ed = e.end_date && e.end_date <= end ? Number(e.end_date.slice(8, 10)) : null;
    lines.push({
      run_id: runId, employee_id: e.id, days: r.days, gross: r2(gross), overtime_hours: base.overtimeHours, overtime_pay: r.overtime_pay, additions: r.additions,
      total_gross: r.total_gross, sgk_base: r.sgk_base, sgk_employee: r.sgk_employee, unemp_employee: r.unemp_employee, tax_base: r.tax_base,
      cum_tax_base: r.cum_tax_base, cum_mw_base: r.cum_mw_base, income_tax: r.income_tax, income_tax_exempt: r.income_tax_exempt,
      stamp_tax: r.stamp_tax, stamp_exempt: r.stamp_exempt, net_pay: r.net_pay, deductions: r.deductions, advances: r.advances, payout: r.payout,
      sgk_employer: r.sgk_employer, unemp_employer: r.unemp_employer, employer_cost: r.employer_cost,
      missing_days_reason: r.days < 30 && !sd && !ed ? (inp?.missing_days_reason ?? '13') : inp?.missing_days_reason ?? null,
      detail: { wage_kind: card.wage_kind, wage: Number(card.wage), start_day: sd, end_day: ed, days_manual: !!inp?.detail?.days_manual, income_tax_calc: r.income_tax_calc, stamp_calc: r.stamp_calc, params_from: prow.valid_from },
    });
  }
  if (!lines.length) return { ok: false, error: tx('No employee with a pay card worked in this period.') };
  if (run.status === 'calculated') {
    const { error } = await s.from('pr_runs').update({ status: 'draft' }).eq('id', runId);
    if (error) return { ok: false, error: error.message };
  }
  const del = await s.from('pr_lines').delete().eq('run_id', runId);
  if (del.error) return { ok: false, error: del.error.message };
  const ins = await s.from('pr_lines').insert(lines);
  if (ins.error) return { ok: false, error: ins.error.message };
  const sum = (k: string) => r2(lines.reduce((a, l) => a + Number(l[k]), 0));
  const totals = { people: lines.length, total_gross: sum('total_gross'), net_pay: sum('net_pay'), payout: sum('payout'), income_tax: sum('income_tax'), stamp_tax: sum('stamp_tax'), sgk_employee: sum('sgk_employee'), unemp_employee: sum('unemp_employee'), sgk_employer: sum('sgk_employer'), unemp_employer: sum('unemp_employer'), employer_cost: sum('employer_cost') };
  const up = await s.from('pr_runs').update({ status: 'calculated', params_id: prow.id, totals }).eq('id', runId);
  if (up.error) return { ok: false, error: up.error.message };
  return { ok: true, n: lines.length };
}
