// Payroll engine: pure functions (no database, no network). Tests: tests/payroll-calc.test.mjs.
// Parameters come from the dated pr_params row; nothing is hard-coded here.
//
// Rules (Turkey, 2022 onwards):
//  - Employee SGK (social security) and unemployment premiums are on premium-bearing earnings (between floor and ceiling).
//  - Income tax base = gross − employee SGK − employee unemployment; brackets apply to the year-to-date base.
//  - Minimum wage exemption: the tax on the minimum wage's income tax base (cumulative) and the minimum wage's stamp tax.
//  - Each item is rounded to the kurus separately (as payroll practice does).

export type TaxBracket = { upto: number | null; rate: number };

export type PayParams = {
  min_wage_gross: number;
  sgk_floor: number;
  sgk_ceiling: number;
  sgk_employee_rate: number;
  unemp_employee_rate: number;
  sgk_employer_rate: number;
  employer_incentive_rate: number;
  unemp_employer_rate: number;
  stamp_rate: number;
  tax_brackets: TaxBracket[];
  mw_tax_exempt: boolean;
  mw_stamp_exempt: boolean;
  severance_ceiling: number;
};

export type PayInput = {
  /** Monthly gross wage (for 30 days). */
  gross: number;
  /** Month number (1–12): for the cumulative minimum wage exemption. */
  month: number;
  /** Premium days; default 30. */
  days?: number;
  /** Cumulative income tax base of earlier months this year. */
  prevCumTaxBase?: number;
  /** Sum of minimum wage income tax bases of earlier months; if omitted, (month−1) × this month's minimum wage base. */
  prevCumMwBase?: number;
  overtimeHours?: number;
  /** Overtime multiplier; default 1.5. */
  overtimeFactor?: number;
  /** Monthly working hours; default 225. */
  monthlyHours?: number;
  /** Extra payments subject to tax and SGK (premium, bonus). */
  additions?: number;
  /** Deductions from net pay (garnishment, union dues, etc.). */
  deductions?: number;
  /** Advance already paid. */
  advances?: number;
};

export type PayResult = {
  days: number;
  gross: number;
  overtime_pay: number;
  additions: number;
  total_gross: number;
  sgk_base: number;
  sgk_employee: number;
  unemp_employee: number;
  tax_base: number;
  cum_tax_base: number;
  cum_mw_base: number;
  income_tax_calc: number;
  income_tax_exempt: number;
  income_tax: number;
  stamp_calc: number;
  stamp_exempt: number;
  stamp_tax: number;
  net_pay: number;
  deductions: number;
  advances: number;
  payout: number;
  sgk_employer: number;
  unemp_employer: number;
  employer_cost: number;
};

/** Rounds to the kurus; 260.055 → 260.06 (without binary floating point error). */
export function r2(x: number): number {
  if (!Number.isFinite(x)) return 0;
  const s = Number(x.toPrecision(15));
  const sign = s < 0 ? -1 : 1;
  return sign * Number(Math.round(Number(Math.abs(s) + 'e2')) + 'e-2');
}

/** Income tax on an additional `base` for a person whose cumulative base is `before`. */
export function incomeTax(before: number, base: number, brackets: TaxBracket[]): number {
  if (base <= 0) return 0;
  let tax = 0, lower = 0;
  const from = Math.max(0, before), to = from + base;
  for (const b of brackets) {
    const upper = b.upto == null ? Infinity : b.upto;
    const a = Math.max(from, lower), z = Math.min(to, upper);
    if (z > a) tax += (z - a) * b.rate;
    lower = upper;
    if (lower >= to) break;
  }
  return tax;
}

/** SGK premium-bearing earnings from gross pay: between floor and ceiling, pro-rated by days. */
export function sgkBase(totalGross: number, days: number, p: Pick<PayParams, 'sgk_floor' | 'sgk_ceiling'>): number {
  if (days <= 0) return 0;
  const f = days / 30;
  return r2(Math.min(Math.max(totalGross, p.sgk_floor * f), p.sgk_ceiling * f));
}

/** One month's income tax base of the minimum wage (pro-rated by days). */
export function minWageTaxBase(p: PayParams, days = 30): number {
  const mw = r2(p.min_wage_gross * days / 30);
  return r2(mw - r2(mw * p.sgk_employee_rate) - r2(mw * p.unemp_employee_rate));
}

/** Gross to net. */
export function grossToNet(input: PayInput, p: PayParams): PayResult {
  const days = Math.max(0, Math.min(30, input.days ?? 30));
  const f = days / 30;
  const gross = r2(input.gross * f);
  const overtime_pay = r2((input.gross / (input.monthlyHours ?? 225)) * (input.overtimeHours ?? 0) * (input.overtimeFactor ?? 1.5));
  const additions = r2(input.additions ?? 0);
  const total_gross = r2(gross + overtime_pay + additions);

  const base = sgkBase(total_gross, days, p);
  const sgk_employee = r2(base * p.sgk_employee_rate);
  const unemp_employee = r2(base * p.unemp_employee_rate);
  const tax_base = r2(Math.max(0, total_gross - sgk_employee - unemp_employee));
  const before = input.prevCumTaxBase ?? 0;
  const income_tax_calc = r2(incomeTax(before, tax_base, p.tax_brackets));

  const mwBase = days > 0 ? minWageTaxBase(p, days) : 0;
  const mwBefore = input.prevCumMwBase ?? minWageTaxBase(p) * (Math.max(1, Math.min(12, input.month)) - 1);
  const income_tax_exempt = p.mw_tax_exempt ? Math.min(income_tax_calc, r2(incomeTax(mwBefore, mwBase, p.tax_brackets))) : 0;
  const income_tax = r2(income_tax_calc - income_tax_exempt);

  const stamp_calc = r2(total_gross * p.stamp_rate);
  const stamp_exempt = p.mw_stamp_exempt ? Math.min(stamp_calc, r2(r2(p.min_wage_gross * f) * p.stamp_rate)) : 0;
  const stamp_tax = r2(stamp_calc - stamp_exempt);

  const net_pay = r2(total_gross - sgk_employee - unemp_employee - income_tax - stamp_tax);
  const deductions = r2(input.deductions ?? 0), advances = r2(input.advances ?? 0);
  const sgk_employer = r2(base * (p.sgk_employer_rate - p.employer_incentive_rate));
  const unemp_employer = r2(base * p.unemp_employer_rate);
  return {
    days, gross, overtime_pay, additions, total_gross, sgk_base: base, sgk_employee, unemp_employee,
    tax_base, cum_tax_base: r2(before + tax_base), cum_mw_base: r2(mwBefore + mwBase),
    income_tax_calc, income_tax_exempt, income_tax, stamp_calc, stamp_exempt, stamp_tax,
    net_pay, deductions, advances, payout: r2(net_pay - deductions - advances),
    sgk_employer, unemp_employer, employer_cost: r2(total_gross + sgk_employer + unemp_employer),
  };
}

/** Net to gross: the monthly gross wage that yields the target net pay (before deductions and advances). */
export function netToGross(targetNet: number, input: Omit<PayInput, 'gross'>, p: PayParams): PayResult {
  const run = (g: number) => grossToNet({ ...input, gross: g }, p);
  let lo = 0, hi = Math.max(targetNet * 3, p.min_wage_gross);
  while (run(hi).net_pay < targetNet) hi *= 2;
  for (let i = 0; i < 80 && hi - lo > 0.001; i++) {
    const mid = (lo + hi) / 2;
    if (run(mid).net_pay < targetNet) lo = mid; else hi = mid;
  }
  // Pick the closest gross at kurus steps.
  let best = run(r2(hi)), g = r2(hi);
  for (const c of [g - 0.02, g - 0.01, g, g + 0.01, g + 0.02].map(r2)) {
    const r = run(c);
    if (Math.abs(r.net_pay - targetNet) < Math.abs(best.net_pay - targetNet)) best = r;
  }
  return best;
}

// ───────────── Severance and notice ─────────────

const DAY = 864e5;
const parse = (d: string) => Date.parse(d + 'T00:00:00Z');
export const serviceDays = (start: string, end: string) => Math.max(0, Math.round((parse(end) - parse(start)) / DAY));

export type SeveranceResult = { eligible: boolean; days: number; base: number; capped: boolean; gross: number; stamp_tax: number; net: number };

/** Severance pay: 30 days of all-in gross pay per full year (capped), part years pro-rated. Only stamp tax is deducted. */
export function severancePay(a: { start: string; end: string; gross: number }, p: Pick<PayParams, 'severance_ceiling' | 'stamp_rate'>): SeveranceResult {
  const days = serviceDays(a.start, a.end);
  const eligible = days >= 365;
  const capped = a.gross > p.severance_ceiling;
  const base = Math.min(a.gross, p.severance_ceiling);
  const gross = eligible ? r2(base * days / 365) : 0;
  const stamp_tax = r2(gross * p.stamp_rate);
  return { eligible, days, base, capped, gross, stamp_tax, net: r2(gross - stamp_tax) };
}

/** Labour Law article 17: under 6 months 2 weeks, 6 months–1.5 years 4 weeks, 1.5–3 years 6 weeks, over 3 years 8 weeks. */
export function noticeWeeks(start: string, end: string): number {
  const s = new Date(parse(start)), e = new Date(parse(end));
  const months = (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + (e.getUTCMonth() - s.getUTCMonth()) - (e.getUTCDate() < s.getUTCDate() ? 1 : 0);
  return months < 6 ? 2 : months < 18 ? 4 : months < 36 ? 6 : 8;
}

export type NoticeResult = { weeks: number; gross: number; income_tax: number; stamp_tax: number; net: number };

/** Notice pay: daily gross × weeks × 7; no SGK premium, income and stamp tax apply. */
export function noticePay(a: { start: string; end: string; gross: number; prevCumTaxBase?: number }, p: Pick<PayParams, 'tax_brackets' | 'stamp_rate'>): NoticeResult {
  const weeks = noticeWeeks(a.start, a.end);
  const gross = r2((a.gross / 30) * weeks * 7);
  const income_tax = r2(incomeTax(a.prevCumTaxBase ?? 0, gross, p.tax_brackets));
  const stamp_tax = r2(gross * p.stamp_rate);
  return { weeks, gross, income_tax, stamp_tax, net: r2(gross - income_tax - stamp_tax) };
}

// ───────────── Parameter and period helpers ─────────────

/** Turns a database row into engine parameters (numeric fields may arrive as text). */
export function toParams(row: Record<string, unknown>): PayParams {
  const n = (k: string) => Number(row[k]);
  const br = (Array.isArray(row.tax_brackets) ? row.tax_brackets : JSON.parse(String(row.tax_brackets ?? '[]'))) as { upto: number | string | null; rate: number | string }[];
  return {
    min_wage_gross: n('min_wage_gross'), sgk_floor: n('sgk_floor'), sgk_ceiling: n('sgk_ceiling'),
    sgk_employee_rate: n('sgk_employee_rate'), unemp_employee_rate: n('unemp_employee_rate'),
    sgk_employer_rate: n('sgk_employer_rate'), employer_incentive_rate: n('employer_incentive_rate'), unemp_employer_rate: n('unemp_employer_rate'),
    stamp_rate: n('stamp_rate'), mw_tax_exempt: row.mw_tax_exempt !== false, mw_stamp_exempt: row.mw_stamp_exempt !== false,
    severance_ceiling: n('severance_ceiling'),
    tax_brackets: br.map((b) => ({ upto: b.upto == null ? null : Number(b.upto), rate: Number(b.rate) })),
  };
}

/** Parameter row valid on a date: latest start date; on the same date the organisation's own row first. */
export function pickParams<T extends { valid_from: string; org_id: string | null }>(rows: T[], onDate: string): T | undefined {
  return rows.filter((r) => r.valid_from <= onDate)
    .sort((a, b) => (a.valid_from === b.valid_from ? (a.org_id ? -1 : 1) - (b.org_id ? -1 : 1) : a.valid_from < b.valid_from ? 1 : -1))[0];
}

/** "2026-03" → last day of the month, "2026-03-31". */
export function periodEnd(period: string): string {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Days worked in the period (30-day basis): partial in the month of hiring or leaving. */
export function periodDays(period: string, start: string, end?: string | null): number {
  const first = period + '-01', last = periodEnd(period);
  if (start > last || (end && end < first)) return 0;
  const s = start > first ? Number(start.slice(8, 10)) : 1;
  const e = end && end < last ? Number(end.slice(8, 10)) : Number(last.slice(8, 10));
  const full = s === 1 && (!end || end >= last);
  // A partial month counts calendar days (SGK), at most 30.
  return full ? 30 : Math.max(0, Math.min(30, e - s + 1));
}
