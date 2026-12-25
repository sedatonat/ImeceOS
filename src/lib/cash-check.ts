import type { CashKind } from './cash-weeks';
import { mondayOf } from './cash-weeks';
import { addDays } from './claims';
import { L } from './tx';

// Did the forecast hold (0162)? The weeks as they stood on a Monday against what moved in the bank and cash accounts afterwards.
export type Shot = { taken_on: string; currency: string; weeks: { week: string; by: Partial<Record<CashKind, number>> }[] };
/** `exchange`: currency that was bought or sold. It only changes the account the money stands on, so it is compared with nothing. */
export type Moved = { currency: string; week: string; kind: CashKind | 'exchange'; amount: number };
export type Group = 'clients' | 'property' | 'buying' | 'subcontractors' | 'payroll' | 'taxes' | 'banks' | 'rest';
/** An invoice, an order and an ordinary week of purchases turn into each other while time passes, so they are compared together. */
const KINDS: Record<Group, CashKind[]> = {
  clients: ['clients', 'next_billings', 'cheques_in'], property: ['property'], buying: ['suppliers', 'orders', 'usual', 'letters', 'cheques_out'], subcontractors: ['subcontractors'], payroll: ['payroll'], taxes: ['taxes'], banks: ['loans', 'loan_in', 'bank_costs'], rest: ['expenses', 'partners_in', 'partners_out', 'other_in', 'other_out'],
};
export const GROUP_NAME: Record<Group, string> = L({ clients: 'Money from clients', property: 'Flats and rents', buying: 'Suppliers and orders', subcontractors: 'Subcontractor payments', payroll: 'Salaries', taxes: 'Taxes and premiums', banks: 'Banks', rest: 'Everything else' });
/** How long before the week the forecast was kept. */
export const AHEAD = [1, 4] as const;
export const BACK = 8;

export type Held = { weeks: number; expected: number; happened: number; off: number | null };
export type Check = { group: Group; happened: number; held: Record<number, Held> };
const sum = (by: Partial<Record<CashKind, number>>, g: Group) => KINDS[g].reduce((a, k) => a + (by[k] ?? 0), 0);
/** The last full weeks, group by group. Only weeks for which a forecast was kept so long before are counted, on both sides. `off`: how many percent more (+) or less (−) than expected. */
export function heldUp(shots: Shot[], moved: Moved[], cur: string, today: string): Check[] {
  const now = mondayOf(today), weeks = Array.from({ length: BACK }, (_, i) => addDays(now, -7 * (BACK - i))), mine = shots.filter((s) => s.currency === cur);
  const kept = (week: string, ahead: number) => { const at = addDays(week, -7 * ahead); return mine.filter((s) => mondayOf(s.taken_on) === at).sort((a, b) => a.taken_on.localeCompare(b.taken_on))[0]?.weeks.find((w) => w.week === week)?.by; };
  const did = (week: string, g: Group) => moved.reduce((a, m) => a + (m.currency === cur && m.week === week && (KINDS[g] as string[]).includes(m.kind) ? m.amount : 0), 0);
  return (Object.keys(KINDS) as Group[]).map((group) => ({
    group, happened: weeks.reduce((a, w) => a + did(w, group), 0),
    held: Object.fromEntries(AHEAD.map((ahead) => {
      const known = weeks.flatMap((w) => { const by = kept(w, ahead); return by ? [{ expected: sum(by, group), happened: did(w, group) }] : []; }), expected = known.reduce((a, k) => a + k.expected, 0), happened = known.reduce((a, k) => a + k.happened, 0);
      return [ahead, { weeks: known.length, expected, happened, off: Math.abs(expected) < 0.5 ? null : Math.round((happened / expected - 1) * 100) }];
    })) as Record<number, Held>,
  })).filter((c) => Math.abs(c.happened) >= 0.5 || AHEAD.some((a) => Math.abs(c.held[a].expected) >= 0.5));
}
/** The group that spoilt the forecast most, in money: what four weeks before was expected and did not happen so. */
export const worst = (list: Check[], ahead: number): Check | null => [...list].filter((c) => c.held[ahead].weeks > 0 && c.held[ahead].off !== null && Math.abs(c.held[ahead].off!) >= 5).sort((a, b) => Math.abs(b.held[ahead].happened - b.held[ahead].expected) - Math.abs(a.held[ahead].happened - a.held[ahead].expected))[0] ?? null;
