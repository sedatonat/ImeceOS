import { L, tx } from './tx';

/** What a new revision of a drawing leaves behind (database: en_impact, en_impact_of). */
export type Impact = {
  document_id: string; project_id: string; number: string; title: string; discipline: string | null; revision_id: string; rev: string; on_day: string; released: boolean; before: string;
  prints: number; pieces: number; waiting: number; orders: number; requests: number; checks: number; firms: number; works: number; effect: Effect | null; note: string | null; checked_on: string | null;
};
export type Effect = 'none' | 'told' | 'price';
export const EFFECTS: Effect[] = ['told', 'none', 'price'];
export const EFFECT_NAME: Record<Effect, string> = L({ told: 'Everybody concerned was told', none: 'It changes nothing for them', price: 'It costs money or time' });
export const EFFECT_TONE: Record<Effect, 'ok' | 'muted' | 'warn'> = { told: 'ok', none: 'muted', price: 'warn' };

export type Trace = { kind: 'print' | 'piece' | 'order' | 'request' | 'check' | 'firm' | 'work'; id: string; title: string | null; sub: string | null; n: number; on_day: string | null; by_rev: string | null };
export const TRACE_NAME: Record<Trace['kind'], string> = L({ print: 'Paper copies on site', piece: 'Pieces begun in the shop', order: 'Orders', request: 'Purchase requests', check: 'Open inspections', firm: 'Firms that did not get the new revision', work: 'Works that need the drawing' });

/** Everything that still follows the older revision. A work in the schedule is only a hint: it follows whatever lies on the table. */
export const touched = (x: Pick<Impact, 'prints' | 'pieces' | 'orders' | 'requests' | 'checks' | 'firms'>) => x.prints + x.pieces + x.orders + x.requests + x.checks + x.firms;
export const traces = (x: Impact): string[] => ([[x.prints, tx('{n} paper copies', { n: x.prints })], [x.pieces, tx('{n} pieces begun', { n: x.pieces })], [x.orders, tx('{n} orders', { n: x.orders })], [x.requests, tx('{n} purchase requests', { n: x.requests })], [x.checks, tx('{n} open inspections', { n: x.checks })], [x.firms, tx('{n} firms', { n: x.firms })]] as [number, string][]).filter(([n]) => n > 0).map(([, t]) => t);
/** What to look at first: somebody follows the old one and nobody has said what that means. A revision that is valid already comes before one the reviewer still has. */
export const pending = (x: Impact) => !x.effect && touched(x) > 0;
export const byWeight = (a: Impact, b: Impact) => Number(b.released) - Number(a.released) || touched(b) - touched(a) || b.on_day.localeCompare(a.on_day) || a.number.localeCompare(b.number, 'tr', { numeric: true });
