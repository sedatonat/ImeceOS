import { dayDiff } from './claims';
import { L, tx } from './tx';

// Damages an insurer pays for (0165): pure calculations, no I/O.

export type DamageKind = 'works' | 'machine' | 'cargo' | 'theft' | 'fire' | 'water' | 'third' | 'person' | 'other';
export const DAMAGE_NAME: Record<DamageKind, string> = L({ works: 'Works or building', machine: 'Machine or vehicle', cargo: 'Goods on the way', theft: 'Theft', fire: 'Fire', water: 'Water or storm', third: 'A neighbour or passer-by', person: 'A worker', other: 'Something else' });
export const DAMAGE_KINDS = Object.keys(DAMAGE_NAME) as DamageKind[];
export type DamageState = 'new' | 'told' | 'claimed' | 'offered' | 'refused' | 'paid' | 'dropped';
export const DSTATE_NAME: Record<DamageState, string> = L({ new: 'Insurer not told', told: 'Insurer told', claimed: 'Papers handed in', offered: 'Offer on the table', refused: 'Refused', paid: 'Paid', dropped: 'Nothing asked for' });
export const DSTATE_TONE: Record<DamageState, 'danger' | 'info' | 'gold' | 'ok' | 'muted'> = { new: 'gold', told: 'info', claimed: 'info', offered: 'gold', refused: 'danger', paid: 'ok', dropped: 'muted' };
export type Damage = {
  id: string; project_id: string; number: string; kind: DamageKind; on_day: string; place: string | null; what: string; guess: number | null; currency: string; source: string | null; paper_id: string | null; tell_by: string; told_on: string | null; file_no: string | null;
  expert: string | null; expert_on: string | null; claimed: number | null; offered: number | null; paid: number; lapses_on: string; state: DamageState; closed_on: string | null; owner_id: string | null; created_by: string | null;
};
export type Policy = { id: string; title: string; issuer: string | null; ref_no: string | null; project_id: string | null; issued_on: string | null; expires_on: string | null; status: string; currency: string | null; owner_id: string | null; terms: Terms | null };
export type Terms = { covers: DamageKind[]; tell_days: number; excess: number | null; excess_pct: number | null; lapse_months: number; tell_who: string | null };
export type DPaper = { id: string; damage_id: string; sort: number; what: string; got_on: string | null };
export type StepKind = 'told' | 'expert' | 'claimed' | 'offered' | 'advance' | 'paid' | 'refused' | 'dropped' | 'open' | 'note';
export type DStep = { id: string; damage_id: string; kind: StepKind; on_day: string; amount: number | null; note: string | null; by_user: string | null };
export const DSTEP_NAME: Record<StepKind, string> = L({ told: 'Insurer told', expert: 'The expert came', claimed: 'Papers and amount handed in', offered: 'The insurer offers', advance: 'Part of the money came', paid: 'Paid, file closed', refused: 'The insurer refuses', dropped: 'We ask for nothing', open: 'Opened again', note: 'Note' });
export type Hint = { source: string; kind: DamageKind; project_id: string; on_day: string; title: string; place: string | null; amount: number | null; currency: string | null };

/** What an insurer usually wants to see. A start: the list of a file can be changed. */
export function papersFor(k: DamageKind): string[] {
  const first = [tx('Photos of the damage and its surroundings'), tx('Report of the event, signed on site')], last = [tx('Repair offer or invoice')];
  const own: Record<DamageKind, string[]> = {
    works: [tx('Drawing or measurement of the damaged part'), tx('Site diary of the day')], machine: [tx('Licence of the machine'), tx('Certificate of the operator'), tx('Report of the service firm')],
    cargo: [tx('Transport document with the remark of the damage'), tx('Written notice to the carrier'), tx('Invoice and packing list')], theft: [tx('Police report'), tx('Stock record of the stolen goods')], fire: [tx('Report of the fire brigade')],
    water: [tx('Weather report of the day')], third: [tx('Written claim of the injured party'), tx('Papers of the damaged property')], person: [tx('Accident notice to social security'), tx('Medical report'), tx('Payslips of the worker')], other: [],
  };
  return [...first, ...own[k], ...(k === 'person' ? [] : last)];
}

// ───────────── What the policy pays ─────────────
/** What we carry ourselves of a damage: the fixed amount or the percentage, whichever is more. null: the policy counts in another currency. */
export function carryOf(t: Terms | null, policyCur: string | null, amount: number, cur: string): number | null {
  if (!t) return 0;
  if (t.excess && policyCur !== cur) return null;
  return Math.max(t.excess ?? 0, (amount * (t.excess_pct ?? 0)) / 100);
}
export type Money = { basis: number | null; carry: number | null; expect: number | null; short: number | null };
/** What can be expected from the insurer, and how far his offer stays below it. */
export function moneyOf(d: Damage, p: Policy | null): Money {
  const basis = d.claimed ?? d.guess, carry = basis === null || !p ? null : carryOf(p.terms, p.currency, basis, d.currency), expect = basis === null || carry === null ? null : Math.max(0, basis - carry);
  return { basis, carry, expect, short: d.offered !== null && expect !== null ? Math.round((expect - d.offered) * 100) / 100 : null };
}
/** The insurer would pay nothing: the damage is smaller than what we carry ourselves. */
export const tooSmall = (d: Damage, p: Policy | null) => { const m = moneyOf(d, p); return m.expect === 0; };

// ───────────── What has to happen next ─────────────
/** tell: the insurer does not know yet · papers: something is missing for the claim · claim: everything is there, hand it in · wait: the insurer has to answer · offer: accept or object · refused: object or give up · closed */
export type NextStep = 'tell' | 'papers' | 'claim' | 'wait' | 'offer' | 'refused' | 'closed';
export type Look = { d: Damage; policy: Policy | null; next: NextStep; missing: DPaper[]; days: number; late: boolean; lapses: number; money: Money };
export const LAPSE_SOON = 90;
export function lookAt(d: Damage, policies: Map<string, Policy>, papers: DPaper[], steps: { damage_id: string; on_day: string; kind: StepKind }[], today: string): Look {
  const policy = d.paper_id ? policies.get(d.paper_id) ?? null : null, missing = papers.filter((p) => p.damage_id === d.id && !p.got_on).sort((a, b) => a.sort - b.sort), last = steps.filter((s) => s.damage_id === d.id && s.kind !== 'note').reduce((a, s) => (s.on_day > a ? s.on_day : a), d.on_day);
  const next: NextStep = d.closed_on ? 'closed' : d.state === 'new' ? 'tell' : d.state === 'told' ? (missing.length ? 'papers' : 'claim') : d.state === 'claimed' ? 'wait' : d.state === 'offered' ? 'offer' : 'refused';
  // Until the insurer knows, the days left; afterwards the days since something last happened
  const days = next === 'tell' ? dayDiff(today, d.tell_by) : dayDiff(last, today);
  return { d, policy, next, missing, days, late: next === 'tell' ? days < 0 : next === 'wait' ? days > 45 : next !== 'closed' && days > 30, lapses: dayDiff(today, d.lapses_on), money: moneyOf(d, policy) };
}
export function nextText(l: Look): string {
  if (l.next === 'tell') return l.days < 0 ? tx('Tell the insurer today: the time ended {n} days ago', { n: -l.days }) : l.days === 0 ? tx('Tell the insurer today') : tx('Tell the insurer within {n} days', { n: l.days });
  if (l.next === 'papers') return tx('{n} papers are missing', { n: l.missing.length });
  if (l.next === 'claim') return tx('All papers are there: hand in the claim');
  if (l.next === 'wait') return tx('The insurer has to answer, for {n} days now', { n: l.days });
  if (l.next === 'offer') return l.money.short !== null && l.money.short > 0.5 ? tx('The offer is lower than the policy promises') : tx('Accept the offer or object');
  if (l.next === 'refused') return tx('Refused: object or give up');
  return DSTATE_NAME[l.d.state];
}
const ORDER: NextStep[] = ['tell', 'refused', 'offer', 'claim', 'papers', 'wait', 'closed'];
export const byUrgency = (a: Look, b: Look) => ORDER.indexOf(a.next) - ORDER.indexOf(b.next) || (a.next === 'tell' ? a.days - b.days : b.days - a.days) || a.d.number.localeCompare(b.d.number);

/** The policy that was in force on that day: that of the project before that of the whole company. */
export function policyFor(list: Policy[], project: string | null, kind: DamageKind, day: string): Policy | null {
  const fit = list.filter((p) => p.status !== 'cancelled' && p.terms?.covers.includes(kind) && (!p.project_id || p.project_id === project) && (p.issued_on ?? '') <= day && (p.expires_on ?? '9999') >= day);
  return fit.sort((a, b) => Number(!a.project_id) - Number(!b.project_id) || (a.expires_on ?? '9999').localeCompare(b.expires_on ?? '9999'))[0] ?? null;
}
/** Kinds of damage for which no policy in force pays: on a project, on that day. */
export const openRisks = (list: Policy[], project: string, day: string): DamageKind[] => (['works', 'machine', 'theft', 'fire', 'water', 'third', 'person', 'cargo'] as DamageKind[]).filter((k) => !policyFor(list, project, k, day));
