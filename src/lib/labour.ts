// Minimum labour of construction sites in Türkiye and the social security of subcontractors (0148). Pure helpers, no database access.
import { addMonths, lastDay } from './camp';
import { L, tx } from './tx';

export type LabourRow = { project_id: string; contract: number; billed: number; progress: number; base_total: number; base_now: number; unit_cost: number | null; need_total: number | null; need_now: number | null; own: number; firms: number; months: number; last_period: string | null; premium_rate: number };
export type LabourSite = { project_id: string; file_no: string | null; kind: 'contract' | 'building'; ratio_code: string | null; ratio: number; area_m2: number | null; class: string | null; started_on: string | null; finished_on: string | null; cleared_on: string | null; note: string | null };
export type Ratio = { code: string; name: string; name_en: string | null; ratio: number; sort: number };
export type UnitCost = { year: number; class: string; amount: number };
export type Declaration = { id: string; project_id: string; vendor_id: string | null; period: string; people: number; days: number; base: number; premium: number | null; paid_on: string | null; note: string | null; created_at: string };
export type FirmMonth = { project_id: string; vendor_id: string; period: string; days: number; people: number; man_days: number };

export const KIND = L({ contract: 'By the progress payments', building: 'By the area of the building' }) as Record<LabourSite['kind'], string>;
export type SiteState = 'setup' | 'short' | 'close' | 'enough' | 'letter' | 'cleared';
export const SITE_STATE: Record<SiteState, string> = L({ setup: 'To be set up', short: 'Too little declared', close: 'Just below the line', enough: 'Enough declared', letter: 'Ask for the letter', cleared: 'Letter received' });
/** Declared so far against what the work done so far asks for. A finished site is measured against the whole job. */
export function siteState(r: LabourRow, s: LabourSite | undefined, today: string): { state: SiteState; need: number; gap: number } {
  if (s?.cleared_on) return { state: 'cleared', need: r.need_total ?? 0, gap: 0 };
  if (!s || r.need_now === null) return { state: 'setup', need: 0, gap: 0 };
  const over = !!s.finished_on && s.finished_on <= today, need = over ? r.need_total! : r.need_now, gap = Math.max(need - r.own - r.firms, 0);
  return { state: gap > need * 0.05 ? 'short' : gap > 0 ? 'close' : over ? 'letter' : 'enough', need, gap };
}

/** A month is declared by a fixed day of the next month and paid by the end of it. */
export const declareBy = (period: string, day: number) => `${addMonths(period, 1).slice(0, 7)}-${String(day).padStart(2, '0')}`;
export const payBy = (period: string) => lastDay(addMonths(period, 1));

export type FirmState = 'none' | 'wait' | 'missing' | 'few' | 'unpaid' | 'declared' | 'ok';
export const FIRM_STATE: Record<FirmState, string> = L({ none: 'Not on site', wait: 'Not due yet', missing: 'No declaration', few: 'Too few people', unpaid: 'Premium not paid', declared: 'Declared, payment not due', ok: 'Declared and paid' });
/** Fewer than nine people declared for every ten we saw a day. */
export const tooFew = (seen: FirmMonth | undefined, d: Declaration | undefined) => !!seen && !!d && d.people < seen.people * 0.9;
export function firmState(seen: FirmMonth | undefined, d: Declaration | undefined, today: string, day: number): FirmState {
  const period = seen?.period ?? d?.period;
  if (!period) return 'none';
  if (!d) return today > declareBy(period, day) ? 'missing' : 'wait';
  if (tooFew(seen, d)) return 'few';
  return d.paid_on ? 'ok' : today > payBy(period) ? 'unpaid' : 'declared';
}
export const TROUBLE: FirmState[] = ['missing', 'unpaid', 'few'];

/** What to write to the firm. */
export function askFirm(st: FirmState, v: { firm: string; site: string; month: string; seen: number; named: number }): string {
  const p = { firm: v.firm, site: v.site, m: v.month, seen: v.seen, named: v.named };
  const end = tx('As the main contractor we answer together with you for these premiums; until this is settled we cannot release your progress payment without a note.');
  return [tx('To {firm}', p), '',
    st === 'missing' ? tx('We have not received your social security declaration for {m} for the site {site}. By our timesheets {seen} people a day worked there. Please send the accepted declaration, the service list and the payment receipt.', p)
      : st === 'few' ? tx('Your social security declaration for {m} for the site {site} names {named} people. By our timesheets {seen} people a day worked there. Please send an additional declaration or explain the difference by name.', p)
      : tx('Your declaration for {m} for the site {site} is here, the payment receipt is not. The premium was due at the end of the following month. Please send the receipt.', p), '', end].join('\n');
}
