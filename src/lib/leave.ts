import { L } from './tx';

/**
 * Annual paid leave (Turkish Labour Law 4857, art. 53). The real calculation is in the database (`hr_leave_entitlement`,
 * `hr_leave_balance`); this file serves the on-screen explanation and preview.
 * Service 1–5 years (5 included) 14 days · more than 5 and under 15: 20 days · 15 years and over 26 days.
 * At least 20 days at age 18 and under or 50 and over. The right accrues on each hiring anniversary; unused days carry over.
 */
export function entitlement(years: number, age?: number | null): number {
  if (!years || years < 1) return 0;
  const bySeniority = years <= 5 ? 14 : years < 15 ? 20 : 26;
  return Math.max(bySeniority, age != null && (age <= 18 || age >= 50) ? 20 : 0);
}

export const LEAVE_KIND: Record<string, string> = L({ annual: 'Annual', sick: 'Sick', unpaid: 'Unpaid', excuse: 'Compassionate', other: 'Other' });
export const LEAVE_STATUS: Record<string, string> = L({ pending: 'Awaiting decision', approved: 'Granted', rejected: 'Rejected', cancelled: 'Canceled' });

export type Balance = { employee_id: string; service_years: number; earned: number; used: number; pending: number; remaining: number; next_accrual_on: string; next_accrual_days: number };

/** Wrap with tx() where shown: a plain string cannot be translated at module level. */
export const LEGAL_NOTE = 'Statutory entitlement: 14 days for 1–5 years, 20 for 5–15, 26 for 15 years and over; at least 20 days under 18 and over 50. The right accrues on each hiring anniversary and unused days carry over.';
