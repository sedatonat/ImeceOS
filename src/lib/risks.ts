// Project risks (0151): what may go wrong, what it would cost, who looks after it; and what the records say before anybody writes it down.
import { fmtDay, fmtNum } from './format';
import { tx, L } from './tx';

export type RiskKind = 'contract' | 'money' | 'time' | 'supply' | 'people' | 'ground' | 'safety' | 'permit' | 'design' | 'other';
export type RiskStatus = 'open' | 'happened' | 'closed';
export type Risk = {
  id: string; project_id: string | null; number: string; title: string; kind: RiskKind; cause: string | null; sign: string | null; chance: number; amount: number | null; currency: string; days: number | null;
  response: 'avoid' | 'reduce' | 'transfer' | 'accept'; action: string | null; action_due: string | null; action_done: string | null; owner_id: string | null; review_on: string; reviewed_on: string | null;
  status: RiskStatus; ended_on: string | null; end_note: string | null; real_amount: number | null; real_days: number | null; source: string | null; link: string | null; created_by: string | null; created_at: string;
};
export type Look = { id: string; risk_id: string; on_day: string; status: RiskStatus; chance: number; amount: number | null; currency: string; days: number | null; note: string | null; created_by: string | null; created_at: string };
export type Reserve = { project_id: string; currency: string; code: string; amount: number; booked: boolean };
export type Signal = { key: string; kind: RiskKind; project_id: string | null; a: Record<string, any>; amount: number | null; cur: string | null; days: number | null; href: string };

export const RISK_KINDS: RiskKind[] = ['contract', 'money', 'time', 'supply', 'people', 'ground', 'safety', 'permit', 'design', 'other'];
export const RISK_KIND: Record<RiskKind, string> = L({ contract: 'Contract', money: 'Money and rates', time: 'Time', supply: 'Supply', people: 'Labour', ground: 'Ground and weather', safety: 'Safety', permit: 'Permits', design: 'Design', other: 'Other' });
export const RESPONSE: Record<Risk['response'], string> = L({ reduce: 'We lower it', avoid: 'We keep out of it', transfer: 'We hand it on (insurance, contract)', accept: 'We carry it' });
/** The middle of each step; a feeling in words is turned into a number the same way for everybody. */
export const CHANCE_PCT = [0, 5, 20, 50, 75, 95];
export const CHANCE: Record<string, string> = L({ 1: 'Hardly', 2: 'Unlikely', 3: 'Even odds', 4: 'Likely', 5: 'Almost certain' });

export const expected = (r: { amount: number | null; chance: number }) => (r.amount === null ? null : (r.amount * CHANCE_PCT[r.chance]) / 100);
export const lookDue = (r: Risk, today: string) => r.status === 'open' && r.review_on <= today;
export const actionLate = (r: Risk, today: string) => r.status === 'open' && !!r.action && !r.action_done && !!r.action_due && r.action_due < today;
export const likely = (r: Risk) => r.chance >= 4;

type Weight = { amount: number | null; currency: string; chance: number; days: number | null };
/** Above zero when a risk grew from `a` to `b`: the expected loss first, then the chance, then the delay. */
export const growth = (a: Weight, b: Weight) => (a.amount !== null && b.amount !== null && a.currency === b.currency ? expected(b)! - expected(a)! : 0) || b.chance - a.chance || (b.days ?? 0) - (a.days ?? 0);
/** Compares the last two looks. */
export function trend(looks: Look[]): 'up' | 'down' | 'same' | null {
  const l = [...looks].sort((a, b) => a.on_day.localeCompare(b.on_day) || a.created_at.localeCompare(b.created_at)).filter((x) => x.status === 'open');
  if (l.length < 2) return null;
  const d = growth(l[l.length - 2], l[l.length - 1]);
  return d > 0 ? 'up' : d < 0 ? 'down' : 'same';
}

/** Money of the open risks of one project against the money set aside for surprises. `rate`: from the currency of a risk to that of the reserve. */
export function coverOf(reserve: Reserve, risks: Risk[], rate: (from: string, to: string) => number | null) {
  let exp = 0, worst = 0, blank = 0;
  for (const r of risks) {
    if (r.status !== 'open' || r.project_id !== reserve.project_id) continue;
    const k = r.currency === reserve.currency ? 1 : rate(r.currency, reserve.currency);
    if (r.amount === null || !k) { blank++; continue; }
    exp += expected(r)! * k; worst += r.amount * k;
  }
  return { expected: exp, worst, blank, left: reserve.amount - exp, short: exp > reserve.amount };
}

/** What a signal says: one line for the title of the risk, one for the reason. */
export function signalText(s: Signal): { title: string; why: string } {
  const a = s.a ?? {}, kind = s.key.split(':')[0];
  switch (kind) {
    case 'late': return { title: tx('The work may end {n} days after the contract date', { n: fmtNum(a.n, 0) }), why: tx('The programme ends on {a}, the contract on {b}.', { a: fmtDay(a.finish), b: fmtDay(a.end) }) };
    case 'over': return { title: tx('The cost may run {n} % over the budget', { n: fmtNum(a.pct, 1) }), why: tx('The last monthly forecast ({m}) says so.', { m: a.month }) };
    case 'unpaid': return { title: tx('{n} payment certificates are not paid', { n: a.n }), why: tx('The oldest one is {n} days late.', { n: a.days }) };
    case 'vendor': return { title: tx('{v} may leave its orders unfinished', { v: a.vendor }), why: a.status === 'blacklist' ? tx('The firm is on the blacklist, {n} of its orders are still running.', { n: a.n }) : tx('The firm is switched off, {n} of its orders are still running.', { n: a.n }) };
    case 'material': return { title: tx('{n} materials have no order yet', { n: a.n }), why: tx('{n} of them should already be on site.', { n: a.late }) };
    case 'design': return { title: tx('{n} design questions stop the work', { n: a.n }), why: tx('The oldest answer is {n} days late.', { n: a.days }) };
    case 'injury': return { title: tx('{n} accidents with lost days in 45 days', { n: a.n }), why: tx('The last one was on {d}.', { d: fmtDay(a.last) }) };
    default: return { title: s.key, why: '' };
  }
}
/** The form filled in from a signal: chance and money are a first guess that the person corrects. Money that waits, or an order that may stop, is not lost: there the person writes the loss. */
export function draftOf(s: Signal): Partial<Risk> {
  const t = signalText(s), kind = s.key.split(':')[0];
  return { title: t.title, cause: t.why || null, kind: s.kind, project_id: s.project_id, amount: kind === 'unpaid' || kind === 'vendor' ? null : s.amount, currency: s.cur ?? 'TRY', days: s.days, chance: kind === 'late' || kind === 'over' ? 4 : 3, source: s.key, link: s.href };
}

export const riskHref = (id: string) => `/app/reports/risks?id=${id}`;
export const byWeight = (value: (r: Risk) => number) => (a: Risk, b: Risk) => value(b) - value(a) || b.chance - a.chance || a.number.localeCompare(b.number);
