import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { byUrgency, LAPSE_SOON, lookAt, nextText } from './damages';
import { loadDamagePapers, loadDamages, loadDamageSteps, loadPolicies } from './damages-server';
import { loadProjects } from './design-server';
import { fmtDay, fmtMoney } from './format';
import { tx } from './tx';
import { askedOf, byNeed, nextOf, sharesOf } from './ventures';
import { loadBooks, loadMatters, loadVentures } from './ventures-server';

/** Days before the end on which a damage, a decision or our own silence becomes urgent. */
const SOON = 3, WEEK = 7;

/** Alert center: partners who pay late, decisions of the partners that hold up the work, damages the insurer does not know about, claims that are lost by waiting (0165). */
export async function ventureAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const [vs, books, { matters, votes }, damages, policies, papers, steps, projects] = await Promise.all([
    loadVentures(s).catch(() => ({ list: [], of: () => [] } as unknown as Awaited<ReturnType<typeof loadVentures>>)), loadBooks(s).catch(() => ({ calls: [], parts: [], moves: [] })), loadMatters(s).catch(() => ({ matters: [], votes: [] })),
    loadDamages(s).catch(() => []), loadPolicies(s).catch(() => []), loadDamagePapers(s).catch(() => []), loadDamageSteps(s).catch(() => []), loadProjects(s),
  ]);
  const job = (id: string) => projects.of(id)?.job_no ?? '', live = vs.list.filter((v) => !v.closed_on);
  const late = live.flatMap((v) => books.calls.filter((c) => c.venture_id === v.id).flatMap((c) => sharesOf(c, vs.of(v.id), books.parts, books.moves, v.late_pct, today).filter((x) => x.late > 0).map((x) => ({ v, c, x })))).sort((a, b) => b.x.late - a.x.late);
  const held = live.flatMap((v) => matters.filter((m) => m.venture_id === v.id && m.state === 'open').map((m) => ({ v, a: askedOf(m, v, vs.of(v.id), votes, today) }))).filter(({ a }) => (a.days !== null && a.days <= WEEK) || (a.quietIn !== null && a.quietIn <= SOON && a.waits.some((p) => p.ours))).sort((x, y) => byNeed(x.a, y.a));
  const byId = new Map(policies.map((p) => [p.id, p])), files = damages.filter((d) => !d.closed_on).map((d) => lookAt(d, byId, papers, steps, today)).sort(byUrgency), href = (id: string) => `/app/contracts/damages?id=${id}`;
  return [
    { key: 'ortak-odeme', group: tx('Joint ventures'), level: 'r', title: tx('A partner is late with a payment'), owner: tx('Finance'), why: tx('The others pay for him until the money is there.'), rows: late.map(({ v, c, x }) => ({ label: `${job(v.project_id)} · ${x.p.ours ? tx('our own share') : x.p.name}`, sub: tx('{call}: {n} open for {d} days', { call: c.number, n: `${fmtMoney(x.open)} ${v.currency}`, d: x.late }), href: '/app/ventures/calls' })) },
    { key: 'ortak-karar', group: tx('Joint ventures'), level: 'a', title: tx('The site waits for a decision of the partners'), owner: tx('Management'), why: tx('Without the answer the order cannot be placed, or silence is counted as a yes.'), rows: held.map(({ v, a }) => ({ label: `${a.m.number} · ${a.m.title}`, sub: [job(v.project_id), a.m.needed_on ? tx('needed on {d}', { d: fmtDay(a.m.needed_on) }) : null, nextOf(a)].filter(Boolean).join(' · '), href: '/app/ventures/decisions' })) },
    { key: 'sigorta-haber', group: tx('Contracts and claims'), level: 'r', title: tx('A damage the insurer does not know about yet'), owner: tx('Whoever looks after the insurance'), why: tx('Told too late, the insurer may cut the payment or refuse it.'), rows: files.filter((l) => l.next === 'tell' && l.days <= SOON).map((l) => ({ label: `${l.d.number} · ${l.d.what}`, sub: nextText(l), href: href(l.d.id) })) },
    { key: 'sigorta-para', group: tx('Contracts and claims'), level: 'a', title: tx('Insurance money is about to be lost'), owner: tx('Whoever looks after the insurance'), why: tx('An unanswered refusal or offer stays as it is, and a claim lapses.'), rows: files.filter((l) => (l.next === 'refused' || l.next === 'offer') && l.days > 14 || (l.next !== 'tell' && l.lapses <= LAPSE_SOON)).map((l) => ({ label: `${l.d.number} · ${l.d.what}`, sub: l.lapses <= LAPSE_SOON ? tx('the claim lapses on {d}', { d: fmtDay(l.d.lapses_on) }) : nextText(l), href: href(l.d.id) })) },
  ];
}
