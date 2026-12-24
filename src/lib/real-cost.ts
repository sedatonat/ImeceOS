/** What an order really cost on site: the goods plus freight, customs, duty, waiting and insurance (lg_real_costs, 0150). Pure. */
import { dayDiff } from './claims';
import { responsibilities } from './incoterms';
import { median } from './procurement';
import { L } from './tx';

export const COST_KINDS = ['freight', 'inland', 'customs', 'duty', 'port', 'waiting', 'insurance', 'other'] as const;
export type CostKind = (typeof COST_KINDS)[number];
export const COST_KIND: Record<CostKind, string> = L({ freight: 'Freight', inland: 'Inland haulage', customs: 'Customs broker', duty: 'Customs duty and tax', port: 'Port and storage', waiting: 'Container waiting', insurance: 'Insurance', other: 'Other costs' });
export type CostRow = { id: string; kind: CostKind; no: string; firm: string; on: string; amount: number; cur: string; own: number | null };
export type RealCost = {
  id: string; number: string; title: string; project_id: string; vendor_id: string | null; vendor: string | null; cur: string; term: string | null; worth: number; carried: number;
  n: number; here: number; last_on: string | null; from: string | null; to: string | null; agreed: number | null; costs: CostRow[];
};

/** Everything on top of the goods, in the currency of the order. */
export const extra = (o: RealCost) => o.costs.reduce((a, c) => a + (c.own ?? 0), 0);
/** The same as a share of what was carried so far; null while nothing is known. */
export const addOn = (o: RealCost) => (o.costs.length && o.carried > 0 ? extra(o) / o.carried : null);
export const partOf = (o: RealCost, k: CostKind) => (o.carried > 0 ? o.costs.filter((c) => c.kind === k).reduce((a, c) => a + (c.own ?? 0), 0) / o.carried : 0);
export const arrived = (o: RealCost) => o.n > 0 && o.here === o.n;
export const abroad = (o: RealCost) => !!o.from && !!o.to && o.from !== o.to;
/** We pay the carriage when the delivery term says so, or when our own transport order carried the goods. */
export const weCarry = (o: RealCost) => o.agreed !== null || responsibilities(o.term)?.mainCarriage === 'buyer';
export const weClear = (o: RealCost) => abroad(o) && responsibilities(o.term)?.importClearance !== 'seller';

/** Which invoices are still to come for goods that are already on site. A week is given for the paper to arrive. */
export function missing(o: RealCost, today: string, grace = 7): CostKind[] {
  if (!arrived(o) || !o.last_on || dayDiff(o.last_on, today) < grace) return [];
  const has = (k: CostKind) => o.costs.some((c) => c.kind === k);
  return [...(weCarry(o) && !has('freight') ? ['freight' as const] : []), ...(weClear(o) && !has('customs') ? ['customs' as const] : [])];
}
/** Freight invoice against the price agreed for the trip: 0.08 = eight per cent dearer. */
export function overAgreed(o: RealCost): number | null {
  const paid = o.costs.filter((c) => c.kind === 'freight').reduce((a, c) => a + (c.own ?? 0), 0);
  return o.agreed && paid ? paid / o.agreed - 1 : null;
}
export const DEARER = 0.05;

export type Lane = { key: string; from: string | null; to: string | null; ours: boolean; n: number; total: number; parts: Record<CostKind, number> };
const laneKey = (o: RealCost) => `${o.from ?? '?'}>${o.to ?? '?'}:${weCarry(o) ? 'we' : 'seller'}`;
/** The usual add-on by route and by who pays the carriage: the middle value of the orders whose invoices are complete. */
export function lanes(list: RealCost[], today: string): Lane[] {
  const by = new Map<string, RealCost[]>();
  for (const o of list) if (arrived(o) && o.costs.length && !missing(o, today, 0).length) by.set(laneKey(o), [...(by.get(laneKey(o)) ?? []), o]);
  return [...by].map(([key, l]) => {
    const parts = Object.fromEntries(COST_KINDS.map((k) => [k, l.reduce((a, o) => a + partOf(o, k), 0) / l.length])) as Record<CostKind, number>, total = median(l.map((o) => addOn(o)!)), sum = Object.values(parts).reduce((a, b) => a + b, 0);
    for (const k of COST_KINDS) parts[k] = sum ? (parts[k] / sum) * total : 0; // the parts are drawn to the length of the middle value
    return { key, from: l[0].from, to: l[0].to, ours: weCarry(l[0]), n: l.length, total, parts };
  }).sort((a, b) => b.n - a.n);
}
export const usual = (all: Lane[], o: RealCost) => { const l = all.find((x) => x.key === laneKey(o)); return l && l.n >= 3 ? l : null; };
/** Clearly dearer than other orders on the same route. */
export const unusual = (all: Lane[], o: RealCost) => { const u = usual(all, o), a = addOn(o); return !!u && a !== null && a > u.total * 1.5 && a - u.total > 0.02; };
