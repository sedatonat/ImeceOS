import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { addDays, dayDiff } from './claims';
import { fmtDay, fmtNum } from './format';
import { capFor, nextRaise, saleStep, type Deal } from './property';
import { loadCalls, loadDeals, loadFinish, loadMoney, loadNames, loadRates } from './property-server';
import { tx } from './tx';

/** Alert center: late buyers and tenants, leases that need a decision, what we owe them, and holds that ran out (0146). Empty for people who may not see buyers and tenants. */
export async function propertyAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const names = await loadNames(s).catch(() => null);
  if (!names?.units.length) return [];
  const [deals, money, calls, rates, finish, holds] = await Promise.all([loadDeals(s).catch(() => []), loadMoney(s).catch(() => new Map()), loadCalls(s).catch(() => []), loadRates(s).catch(() => []), loadFinish(s).catch(() => new Map<string, string>()),
    s.from('re_holds').select('id, unit_id, person, until_on').is('closed_on', null).lt('until_on', today).then((r) => (r.data ?? []) as { id: string; unit_id: string; person: string; until_on: string }[])]);
  const live = deals.filter((d) => d.status === 'active'), m = (d: Deal) => money.get(d.id), amount = (n: number, d: Deal) => `${fmtNum(n, 0)} ${d.currency}`;
  // Somebody who promised a day is left alone until it has passed.
  const promise = new Map<string, string>(); for (const c of calls) if (c.promise_on && !promise.has(c.deal_id)) promise.set(c.deal_id, c.promise_on);
  const late = deals.filter((d) => d.status !== 'cancelled' && (m(d)?.late ?? 0) > 0.5 && !((promise.get(d.id) ?? '') >= today)).sort((a, b) => m(b)!.late - m(a)!.late);
  const leases = live.filter((d) => d.kind === 'lease' && !d.leave_on), raise = leases.flatMap((d) => { const r = nextRaise(d); return r && r <= addDays(today, 30) ? [{ d, r }] : []; }), ends = leases.filter((d) => d.end_on! <= addDays(today, 60) && !raise.some((x) => x.d.id === d.id));
  const deeds = live.filter((d) => d.kind === 'sale' && saleStep(d, m(d)) === 'deed_due' && (m(d)?.last_on ?? today) <= addDays(today, -14)), back = deals.filter((d) => d.refund && !d.refunded_on && d.refund_by && d.refund_by <= addDays(today, 14));
  const waiting = new Map<string, { d: Deal; n: number; end: string }>();
  for (const d of live) { const b = names.building(d.unit_id), end = b?.project_id && finish.get(b.project_id); if (d.kind === 'sale' && end && !d.handed_on && d.promised_on && d.promised_on < end) { const k = `${b!.id}${d.promised_on}`, x = waiting.get(k); waiting.set(k, { d, n: (x?.n ?? 0) + 1, end }); } }
  const page = (d: Deal, extra = '') => `/app/property/${d.kind === 'sale' ? 'sales' : 'rents'}?id=${d.id}${extra}`;
  return [
    { key: 'emlak-gec', group: tx('Property'), level: 'r', title: tx('A buyer or tenant is late'), owner: tx('Property manager'), why: tx('Whoever is called in the first week usually pays; after three months it goes to a lawyer.'), rows: late.map((d) => ({ label: `${d.person} · ${names.name(d.unit_id)}`, sub: `${amount(m(d)!.late, d)}${promise.has(d.id) ? ` · ${tx('did not keep {d}', { d: fmtDay(promise.get(d.id)) })}` : ''}`, href: `/app/property/money?id=${d.id}`, when: m(d)!.late_since })) },
    { key: 'emlak-kira', group: tx('Property'), level: 'a', title: tx('A lease needs a decision'), owner: tx('Property manager'), why: tx('A raise that is forgotten is lost for a whole year.'), rows: [...raise.map(({ d, r }) => { const c = d.raise_by === 'fixed' ? Number(d.raise_pct ?? 0) : capFor(rates, names.building(d.unit_id)?.country ?? 'TR', r)?.pct; return { label: `${d.person} · ${names.name(d.unit_id)}`, sub: [tx('the rent may go up'), c ? tx('up to {n}%', { n: fmtNum(c, 2) }) : null, d.end_on! <= addDays(today, 60) ? tx('the lease ends on {d}', { d: fmtDay(d.end_on) }) : null].filter(Boolean).join(' · '), href: page(d, '&do=raise'), when: r }; }),
      ...ends.map((d) => ({ label: `${d.person} · ${names.name(d.unit_id)}`, sub: tx('the lease ends on {d}', { d: fmtDay(d.end_on) }), href: page(d), when: d.end_on }))] },
    { key: 'emlak-borc', group: tx('Property'), level: 'r', title: tx('We owe a buyer or tenant something'), owner: tx('Property manager'), why: tx('A deed, a deposit or the keys on the promised day: this is where complaints and lawsuits begin.'), rows: [
      ...back.map((d) => ({ label: `${d.person} · ${names.name(d.unit_id)}`, sub: tx('{a} to give back', { a: amount(d.refund!, d) }), href: page(d), when: d.refund_by })),
      ...[...waiting.values()].map(({ d, n, end }) => ({ label: tx('{b}: {n} homes promised too early', { b: names.building(d.unit_id)?.name ?? '', n }), sub: tx('promised for {a}, the site expects to finish on {b} ({n} days later)', { a: fmtDay(d.promised_on), b: fmtDay(end), n: dayDiff(d.promised_on!, end) }), href: `/app/property/sales?b=${names.building(d.unit_id)?.id}`, when: d.promised_on })),
      ...deeds.map((d) => ({ label: `${d.person} · ${names.name(d.unit_id)}`, sub: tx('paid in full, the title deed is not given'), href: page(d, '&do=deed'), when: m(d)?.last_on ?? null }))] },
    { key: 'emlak-ayir', group: tx('Property'), level: 'a', title: tx('A unit is held longer than agreed'), owner: tx('Property manager'), why: tx('Somebody else could buy it.'), rows: holds.map((h) => ({ label: `${h.person} · ${names.name(h.unit_id)}`, sub: tx('held until {d}', { d: fmtDay(h.until_on) }), href: `/app/property?b=${names.building(h.unit_id)?.id}&u=${h.unit_id}`, when: h.until_on })) },
  ];
}
