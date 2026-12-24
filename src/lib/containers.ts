/** The running clock of a container (lg_container_clock, 0150): from the day it leaves the ship to the day the empty box is handed back. Both days count. Pure. */
import { addDays, dayDiff } from './claims';
import { L } from './tx';

export type TariffStep = { days?: number | null; rate: number };
export type Box = {
  id: string; no: string; type: string | null; size: BoxSize; line: string | null; voyage_id: string | null; voyage: string | null; project_id: string | null; from: string | null; to: string | null; mode: string | null; eta: string | null;
  port_on: string | null; out_on: string | null; site_on: string | null; at_site: boolean; empty_on: string | null; back_on: string | null; place: string | null; free: number | null; steps: TariffStep[]; cur: string | null; orders: { id: string; number: string }[]; goods: string | null;
  cleared: boolean | null; cleared_on: string | null; paper: string | null; paper_on: string | null; point: string | null; trouble: string | null; trouble_kind: string | null; reason: LateReason | null; billed_days: number | null; billed: number | null; billed_cur: string | null; note: string | null;
};
export type BoxSize = '20' | '40' | 'special' | 'reefer';
export const BOX_SIZE: Record<BoxSize, string> = L({ '20': "20'", '40': "40'", special: 'Open top or flat', reefer: 'Refrigerated' });
export const LATE_REASONS = ['customs', 'documents', 'truck', 'site', 'return', 'line'] as const;
export type LateReason = (typeof LATE_REASONS)[number];
export const LATE_REASON: Record<LateReason, string> = L({ customs: 'Customs took long', documents: 'A document was missing', truck: 'No truck from the port', site: 'Not unloaded at the site', return: 'The empty box was not taken back', line: 'The line or the port caused it' });
/** The same reasons for a summary card, where there is room for two or three words. */
export const MOSTLY: Record<LateReason, string> = L({ customs: 'mostly at customs', documents: 'mostly missing papers', truck: 'mostly no truck', site: 'mostly slow unloading', return: 'mostly late empties', line: 'mostly the carrier' });

export type BoxStage = 'sea' | 'customs' | 'truck' | 'road' | 'full' | 'empty' | 'back';
export const BOX_STAGE: Record<BoxStage, string> = L({ sea: 'Not at the port yet', customs: 'At the port, in customs', truck: 'At the port, customs done', road: 'On the road to the site', full: 'At the site, not emptied', empty: 'Empty, to be handed back', back: 'Handed back' });
/** The next step of each stage, and the word on its button. */
export const NEXT_STEP: Partial<Record<BoxStage, [string, string]>> = { sea: ['port', 'It reached the port'], customs: ['out', 'It left the port'], truck: ['out', 'It left the port'], road: ['site', 'It is at the site'], full: ['empty', 'It is emptied'], empty: ['back', 'Handed back to the line'] };
export const stageOf = (b: Box): BoxStage => (b.back_on ? 'back' : b.empty_on ? 'empty' : b.site_on || b.at_site ? 'full' : b.out_on ? 'road' : !b.port_on ? 'sea' : b.cleared === false ? 'customs' : 'truck');

/** Cost of the days after the free time; the last step goes on without an end. */
export function charge(over: number, steps: TariffStep[]): number {
  let left = Math.max(over, 0), sum = 0;
  for (const s of steps) { const d = s.days ? Math.min(left, s.days) : left; sum += d * Number(s.rate); left -= d; if (left <= 0) break; }
  return sum;
}
export const usedDays = (b: Box, today: string) => (b.port_on ? dayDiff(b.port_on, b.back_on ?? today) + 1 : 0);
export const lastFree = (b: Box) => (b.port_on && b.free !== null ? addDays(b.port_on, b.free - 1) : null);
/** Free days still left after today; below zero the box is late. */
export const daysLeft = (b: Box, today: string) => { const l = lastFree(b); return l ? dayDiff(b.back_on ?? today, l) : null; };
export const overDays = (b: Box, today: string) => Math.max(-(daysLeft(b, today) ?? 0), 0);
export const dueSoFar = (b: Box, today: string) => charge(overDays(b, today), b.steps);
export const perDay = (b: Box, today: string) => charge(overDays(b, today) + 1, b.steps) - charge(overDays(b, today), b.steps);
export const WARN = 3;
export const isRunning = (b: Box) => !!b.port_on && !b.back_on;
/** The one that costs, or will cost, first stands on top; boxes still at sea come last. */
export const byClock = (today: string) => (a: Box, b: Box) => (a.port_on ? 0 : 1) - (b.port_on ? 0 : 1) || (daysLeft(a, today) ?? 999) - (daysLeft(b, today) ?? 999) || (a.eta ?? '9').localeCompare(b.eta ?? '9') || a.no.localeCompare(b.no);
/** The line charged more days than we count: worth an objection. */
export const billedTooMuch = (b: Box, today: string) => b.billed_days !== null && b.billed_days > overDays(b, today);
