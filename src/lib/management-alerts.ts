import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { addMonths, monthOf } from './camp';
import { loadFinishes, loadWords } from './changes-server';
import { addDays, dayDiff } from './claims';
import { istDay } from './day';
import { loadProjects } from './design-server';
import { byNeed, loadEffects, stateOf } from './effects';
import { monthLabel } from './finance';
import { loadFloors } from './floor-server';
import { fmtDay, pctText } from './format';
import { billGap, billWrong, nets, toRead } from './meters';
import { loadFirmUse, loadMeterMonth, loadMeters } from './meters-server';
import { loadBuildings } from './property-server';
import { lastDay, subState } from './subs';
import { loadSubs } from './subs-server';
import { tx } from './tx';

/** An end that moved by a week or more needs a sentence; it is looked for this many days back. */
const MOVED = 7, BACK = 45;
/** From this day of the month on the meters have to be read, and from this day on the month before has to be charged. */
const READ_BY = 5, CHARGED_BY = 10;

/** The projects whose end moved after the last sentence somebody wrote about them. */
async function unexplained(s: SupabaseClient, today: string) {
  const from = addDays(today, -BACK), [finishes, words] = await Promise.all([loadFinishes(s, from), loadWords(s, from)]);
  const said = (id: string) => words.filter((w) => w.project_id === id).map((w) => istDay(w.written_at)).sort().at(-1) ?? null, late = (f?: { was: string | null; is_now: string | null }) => (f?.was && f.is_now ? dayDiff(f.was, f.is_now) : 0);
  const moved = finishes.filter((f) => late(f) >= MOVED), days = [...new Set(moved.map((f) => said(f.project_id)).filter((d): d is string => !!d))], since = new Map(await Promise.all(days.map(async (d) => [d, await loadFinishes(s, d)] as const)));
  return moved.map((f) => { const d = said(f.project_id); return d ? since.get(d)!.find((x) => x.project_id === f.project_id) ?? f : f; }).filter((f) => late(f) >= MOVED).map((f) => ({ id: f.project_id, days: late(f), end: f.is_now! })).sort((a, b) => b.days - a.days);
}

/** What is open at the meters of each site: numbers nobody read, firms nobody charged, bills and losses that do not fit. */
async function openMeters(s: SupabaseClient, today: string) {
  const day = Number(today.slice(8)), month = addMonths(monthOf(today), day > CHARGED_BY ? -1 : -2);
  const [meters, now, uses, firms] = await Promise.all([loadMeters(s), loadMeterMonth(s, monthOf(today)), loadMeterMonth(s, month), loadFirmUse(s, month)]), last = new Map(now.map((u) => [u.meter_id, u]));
  return { month, sites: [...new Set(meters.map((m) => m.project_id))].map((id) => {
    const mine = meters.filter((m) => m.project_id === id), list = nets(mine, uses, month);
    return { id, unread: day > READ_BY ? mine.filter((m) => toRead(m, last.get(m.id), today)).length : 0, firms: firms.filter((x) => x.project_id === id && x.ready && !x.charge_id && x.amount > 0).length,
      bills: list.filter((n) => { const g = billGap(n.use?.billed, n.use?.counted); return billWrong(g) && g! > 0; }).length, lost: Math.max(0, ...list.map((n) => n.lostPct ?? 0)) };
  }).filter((x) => x.unread + x.firms + x.bills > 0 || x.lost > 12) };
}

/** Alert center: ends that moved without a word, meters, subscriptions, corrections to judge, the lowest price (0169). */
export async function managementAlerts(s: SupabaseClient, today: string, want: (key: string) => boolean): Promise<Alert[]> {
  const [moved, meters, subs, effects, floors, projects, buildings] = await Promise.all([
    want('degisti') ? unexplained(s, today).catch(() => []) : [], want('sayac') ? openMeters(s, today).catch(() => null) : null, want('abonelik') ? loadSubs(s).catch(() => null) : null,
    want('duzeltme') ? loadEffects(s, addDays(today, -365)).catch(() => []) : [], want('taban-fiyat') ? loadFloors(s, today).catch(() => []) : [], loadProjects(s), want('taban-fiyat') ? loadBuildings(s) : null]);
  const site = (id: string | null) => projects.of(id)?.name ?? '—', open = projects.live.map((p) => p.id);
  const turn = (subs?.subs ?? []).filter((x) => !x.ended_on).map((x) => ({ x, st: subState(x, today), gone: subs!.counts.get(x.id)?.gone ?? 0 })).filter((r) => ['missed', 'decide', 'ends'].includes(r.st) || (r.x.per === 'seat' && r.gone > 0)).sort((a, b) => a.x.renews_on.localeCompare(b.x.renews_on));
  return [
    { key: 'degisti', group: tx('Reports'), level: 'a', title: tx('The end of a project moved, and nobody wrote why'), owner: tx('Project manager'), why: tx('One sentence now saves the question in every meeting that follows.'), rows: moved.filter((m) => open.includes(m.id)).map((m) => ({ label: site(m.id), sub: tx('{n} days later, now {d}', { n: m.days, d: fmtDay(m.end) }), href: `/app/reports/changes?p=${m.id}`, when: null })) },
    { key: 'sayac', group: tx('Camp and meals'), level: 'a', title: tx('Meters nobody read, charged or checked'), owner: tx('Camp manager'), why: tx('What is not charged to the firm that used it is paid by us.'), rows: (meters?.sites ?? []).map((x) => ({ label: site(x.id), sub: [x.unread ? tx('{n} meters not read', { n: x.unread }) : '', x.firms ? tx('{m}: {n} firms not charged', { m: monthLabel(meters!.month.slice(0, 7)), n: x.firms }) : '', x.bills ? tx('the supplier’s bill is too high') : '', x.lost > 12 ? tx('{p} of a line is nobody’s', { p: pctText(Math.round(x.lost)) }) : ''].filter(Boolean).join(', '), href: `/app/camp/meters?p=${x.id}${x.unread && !x.firms ? '' : `&m=${meters!.month.slice(0, 7)}`}`, when: null })) },
    { key: 'abonelik', group: tx('IT'), level: 'a', title: tx('Subscriptions that need a decision'), owner: tx('IT'), why: tx('After the last day to cancel it is paid for another year.'), rows: turn.map(({ x, st, gone }) => ({ label: x.name, sub: [st === 'missed' ? tx('renews itself on {d}', { d: fmtDay(x.renews_on) }) : st === 'decide' ? tx('cancel until {d}', { d: fmtDay(lastDay(x)) }) : st === 'ends' ? tx('ends on {d}', { d: fmtDay(x.renews_on) }) : '', gone ? tx('{n} seats of people who left', { n: gone }) : ''].filter(Boolean).join(', '), href: `/app/it/subscriptions?id=${x.id}`, when: st === 'decide' ? lastDay(x) : null })) },
    { key: 'duzeltme', group: tx('Quality'), level: 'a', title: tx('Nobody checked whether the correction held'), owner: tx('Quality'), why: tx('If the same fault comes back, it was the wrong correction, and it is paid for twice.'), rows: effects.filter((e) => ['due', 'back'].includes(stateOf(e, today))).sort(byNeed).map((e) => ({ label: e.title, sub: `${e.number} · ${site(e.project_id)}${e.again ? ` · ${tx('came again {n} times', { n: e.again })}` : ''}`, href: `/app/qaqc/effects?id=${e.id}`, when: e.result ? e.again_on : e.check_on })) },
    { key: 'taban-fiyat', group: tx('Property'), level: 'r', title: tx('The list prices no longer bring cost and profit'), owner: tx('Property manager'), why: tx('Every discount now comes out of the profit, and then out of the cost.'), rows: floors.filter((r) => r.a?.state === 'below').map((r) => ({ label: buildings?.of(r.x.building_id)?.name ?? '—', sub: tx('what is left must bring {p} of its list price', { p: pctText(Math.round(r.a!.goalRate * 100)) }), href: `/app/property/remaining?b=${r.x.building_id}`, when: null })) },
  ];
}
