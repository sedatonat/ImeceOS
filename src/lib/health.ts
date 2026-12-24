// Data health (0151): holes in the master data that stop work without a word. The database finds them, here is what each one means and where it is repaired.
import { fmtDay, fmtNum } from './format';
import { tx, L } from './tx';

export type Finding = { ref: string; label: string; a: Record<string, any>; href: string };
export type LeftOut = Finding & { note: string; until: string | null };
export type CheckRow = { key: string; n: number; skipped: number; rows: Finding[]; out: LeftOut[] };
export type HealthState = { checks: CheckRow[]; before: Record<string, number>; since: string | null };
export type Weight = 'stop' | 'money' | 'slow';
export type Area = 'people' | 'vendors' | 'materials' | 'projects' | 'books';

/** The dearest first: what stops somebody today, what loses money or trust in the figures, what only makes work slower. */
export const CHECKS: { key: string; weight: Weight; area: Area }[] = [
  { key: 'role_empty', weight: 'stop', area: 'people' }, { key: 'role_part', weight: 'stop', area: 'people' }, { key: 'role_away', weight: 'stop', area: 'people' }, { key: 'boss_left', weight: 'stop', area: 'people' }, { key: 'vendor_iban', weight: 'stop', area: 'vendors' }, { key: 'no_right', weight: 'stop', area: 'people' },
  { key: 'left_active', weight: 'money', area: 'people' }, { key: 'stock_minus', weight: 'money', area: 'materials' }, { key: 'order_code', weight: 'money', area: 'projects' }, { key: 'vendor_twin', weight: 'money', area: 'vendors' }, { key: 'code_twin', weight: 'money', area: 'materials' }, { key: 'rate_old', weight: 'money', area: 'books' }, { key: 'asset_card', weight: 'money', area: 'books' }, { key: 'month_open', weight: 'money', area: 'books' },
  { key: 'vendor_tax', weight: 'slow', area: 'vendors' }, { key: 'project_gap', weight: 'slow', area: 'projects' }, { key: 'no_boss', weight: 'slow', area: 'people' }, { key: 'code_free', weight: 'slow', area: 'materials' },
];
export const WEIGHT = L({ stop: 'Stops work', money: 'Costs money or trust', slow: 'Slows work down' }) as Record<Weight, string>;
export const CHECK_TITLE = L({
  role_empty: 'Approval roles that nobody holds', role_part: 'Approval roles missing on some sites', role_away: 'The only approver is on leave', boss_left: 'People whose manager has left', no_right: 'Accounts that can see nothing', left_active: 'People who left and can still sign in', no_boss: 'People without a manager',
  vendor_iban: 'Vendors without a bank account', vendor_tax: 'Vendors without a tax number', vendor_twin: 'Vendors with the same tax number', code_twin: 'The same material under two codes', code_free: 'Materials asked for again and again without a code', stock_minus: 'Stock below zero',
  project_gap: 'Projects with a missing part', order_code: 'Orders on a work code without a budget', rate_old: 'Exchange rates out of date', month_open: 'Old months still open', asset_card: 'Own machines without an asset card',
}) as Record<string, string>;
export const CHECK_WHY = L({
  role_empty: 'Requests and orders stop at this step, and nobody gets a message.', role_part: 'On these sites approval stops at this step.', role_away: 'Until they are back nobody can approve. A deputy solves it.', boss_left: 'Their leave requests and reminders go to somebody who is gone.', no_right: 'They sign in and find an empty page.',
  left_active: 'Their account stayed open after the last working day.', no_boss: 'Their leave requests have no approver.', vendor_iban: 'Their approved invoices cannot go into the payment list.', vendor_tax: 'An incoming invoice does not find its vendor by itself.', vendor_twin: 'Orders and debts are split over two records; nobody sees the whole.',
  code_twin: 'One shows stock, the other is bought again.', code_free: 'Their price and stock cannot be followed.', stock_minus: 'Something went out that never came in on paper.', project_gap: 'Reports of these projects stay half empty.', order_code: 'Their cost does not show in the budget comparison.',
  rate_old: 'Amounts in this currency are turned over at an old rate.', month_open: 'Anybody may still change the figures of these months.', asset_card: 'No depreciation is booked for them.',
}) as Record<string, string>;
export const CHECK_FIX = L({
  role_empty: 'Give the role to a person.', role_part: 'Give the role for these sites, or for all of them.', role_away: 'Name a deputy for the days of the leave.', boss_left: 'Choose a new manager on the personnel cards; from Excel for many at once.', no_right: 'Give the account a department profile.', left_active: 'Close the account.', no_boss: 'Choose a manager on the personnel card.',
  vendor_iban: 'Ask the vendor in writing and check the number by phone before saving it.', vendor_tax: 'Copy it from the last invoice of the vendor.', vendor_twin: 'Merge the two records; orders and invoices move along.', code_twin: 'Keep one code and close the other.', code_free: 'Open a stock code and choose it on the request.', stock_minus: 'Enter the missing receipt, or correct it with a count.',
  project_gap: 'Complete the parts named on the right.', order_code: 'Move the lines to a budgeted code, or add a budget line.', rate_old: 'Enter the rate of today.', month_open: 'Close them on the month-end page.', asset_card: 'Open the cards in one go on the fixed assets page.',
}) as Record<string, string>;
const PART = L({ contract: 'contract', budget: 'budget', plan: 'programme', store: 'warehouse', places: 'site locations' }) as Record<string, string>;

/** What stands on the right of a finding. */
export function findingText(key: string, a: Record<string, any>): string {
  switch (key) {
    case 'role_empty': return a.n ? tx('{n} approvals wait', { n: a.n }) : tx('nothing waits now');
    case 'role_part': return tx('missing on {p}', { p: a.projects });
    case 'role_away': return tx('{who} is away {a} to {b}', { who: a.who, a: fmtDay(a.from), b: fmtDay(a.until) });
    case 'left_active': return tx('left on {d}', { d: fmtDay(a.on) });
    case 'boss_left': return tx('left on {d}, {n} people', { d: fmtDay(a.on), n: a.n });
    case 'no_boss': return a.title ?? '';
    case 'vendor_tax': return tx('{n} open orders', { n: a.n });
    case 'vendor_iban': return tx('{n} approved invoices', { n: a.n });
    case 'vendor_twin': return tx('{n} records with {t}', { n: a.n, t: a.tax });
    case 'code_twin': return a.codes ?? '';
    case 'code_free': return tx('asked for {n} times', { n: a.n });
    case 'stock_minus': return `${fmtNum(Number(a.qty))} ${a.unit ?? ''} · ${a.store}`;
    case 'project_gap': return (a.missing as string[]).map((m) => PART[m] ?? m).join(', ');
    case 'order_code': return [tx('{n} lines', { n: a.n }), a.title].filter(Boolean).join(' · ');
    case 'rate_old': return a.last ? tx('last rate: {d}', { d: fmtDay(a.last) }) : tx('no rate at all');
    case 'month_open': return tx('{n} months, the first from {d}', { n: a.n, d: fmtDay(a.first) });
    default: return '';
  }
}

/** The checks in their order, with the change since the first count of the month. A check without a finding has n = 0. */
export function checkList(h: HealthState) {
  return CHECKS.map((c) => { const f = h.checks.find((x) => x.key === c.key), n = f?.n ?? 0, was = h.since ? h.before[c.key] ?? 0 : null; return { ...c, n, skipped: f?.skipped ?? 0, rows: f?.rows ?? [], out: f?.out ?? [], change: was === null ? null : n - was }; });
}
