import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { addMonths, billLines, MEALS, monthOf, toCheck } from './camp';
import { loadBills, loadCamps, loadCharges, loadFirmMonth, loadMealMonths, loadPrices, loadSleepers } from './camp-server';
import { addDays } from './claims';
import { loadPeople } from './claims-server';
import { vendorNames } from './completions-server';
import { loadProjects } from './design-server';
import { monthLabel } from './finance';
import { fmtDay, fmtNum } from './format';
import { found, itemsOf, waits } from './people-plan';
import { loadCandidates, loadMovers, loadOpenings, loadRules } from './people-plan-server';
import { tx } from './tx';

/** Alert center: beds nobody sleeps in, a caterer's invoice above our count, a finished month nobody charged to the firms (0144). */
export async function campAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const camps = await loadCamps(s).catch(() => null);
  if (!camps?.live.length) return [];
  const last = addMonths(monthOf(today), -1), [beds, bills, eaten, prices, charges, months] = await Promise.all([
    loadSleepers(s, undefined, true).catch(() => []), loadBills(s, addMonths(last, -2)).catch(() => []), loadMealMonths(s, addMonths(last, -2)).catch(() => []), loadPrices(s).catch(() => []), loadCharges(s, last).catch(() => []),
    Promise.all(camps.live.map((c) => loadFirmMonth(s, c.id, last).catch(() => [])))]);
  const camp = (id: string) => camps.list.find((c) => c.id === id), over = bills.flatMap((b) => { const c = camp(b.camp_id); if (!c) return []; const sum = billLines(eaten.filter((m) => m.camp_id === c.id && m.month === b.month), b, prices.filter((p) => p.camp_id === c.id), c.pay_by).reduce((a, l) => a + l.amount, 0); return sum > 0 ? [{ b, c, sum }] : []; });
  const open = camps.live.flatMap((c, i) => months[i].filter((r) => r.amount > 0 && !charges.some((x) => x.camp_id === c.id && x.vendor_id === r.vendor_id && x.month === last)).map((r) => ({ c, r }))).sort((a, b) => b.r.amount - a.r.amount), firm = await vendorNames(s, open.map((x) => x.r.vendor_id));
  return [
    { key: 'kamp-yatak', group: tx('Camp and meals'), level: 'a', title: tx('A bed looks taken, nobody sleeps there'), owner: tx('Camp manager'), why: tx('The bed could be given to somebody today.'), rows: beds.filter((b) => toCheck(b, today)).map((b) => ({ label: `${camp(b.camp_id)?.name ?? ''} · ${b.room} · ${b.person}`, sub: b.state === 'gone' ? tx('left the company') : b.state === 'over' ? tx('should have moved out') : tx('never came'), href: `/app/camp?c=${b.camp_id}#check`, when: b.since ?? undefined })) },
    { key: 'yemek-fatura', group: tx('Camp and meals'), level: 'r', title: tx("The caterer's invoice is above our count"), owner: tx('Camp manager'), why: tx('Ask for a credit note before the invoice is paid.'), rows: over.map(({ b, c, sum }) => ({ label: `${c.name} · ${monthLabel(b.month.slice(0, 7))}`, sub: `${fmtNum(sum, 0)} ${c.currency}${b.invoice_no ? ` · ${b.invoice_no}` : ''}`, href: `/app/camp/meals?c=${c.id}&m=${b.month}` })) },
    { key: 'kamp-yansit', group: tx('Camp and meals'), level: 'a', title: tx('Beds and meals of last month are not charged'), owner: tx('Camp manager'), why: tx('After the progress payment is approved the firm can no longer be charged with it.'), rows: open.map(({ c, r }) => ({ label: `${firm(r.vendor_id)} · ${c.name}`, sub: [`${fmtNum(r.amount, 0)} ${c.currency}`, tx('{n} nights', { n: fmtNum(r.nights, 0) }), tx('{n} meals', { n: fmtNum(MEALS.reduce((a, m) => a + r[m], 0), 0) })].join(' · '), href: `/app/camp/firms?m=${last}&v=${c.id}:${r.vendor_id}` })) },
  ];
}

/** Without these nobody may start; the other items of the list are not an alert. */
const PAPERS = ['contract', 'sgk_in', 'sgk_in_site', 'health', 'safety'];

/** Alert center: openings whose day has come, candidates nobody answers, people who start without a contract or who left with something of ours (0144). */
export async function peopleAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const [openings, cands, rules, joins, leaves, people, projects] = await Promise.all([loadOpenings(s).catch(() => []), loadCandidates(s).catch(() => []), loadRules(s).catch(() => []), loadMovers(s, 'join', addDays(today, -21), addDays(today, 3)).catch(() => []), loadMovers(s, 'leave', addDays(today, -21), today).catch(() => []), loadPeople(s), loadProjects(s)]);
  const place = (id: string | null) => projects.of(id)?.job_no ?? tx('Head office'), by = new Map(rules.map((r) => [r.id, r])), open = openings.filter((o) => o.status === 'open'), short = open.filter((o) => o.needed_on <= addDays(today, 7) && found(o, cands) < o.people);
  const quiet = open.map((o) => ({ o, n: cands.filter((c) => c.opening_id === o.id && waits(c, today)).length })).filter((x) => x.n), late = (list: typeof joins) => list.map((m) => ({ m, items: itemsOf(m, by, today).filter((i) => i.state === 'late') })).filter((x) => x.items.length);
  const row = (kind: 'join' | 'leave') => ({ m, items }: ReturnType<typeof late>[number]) => ({ label: `${m.name} · ${m.reg_no}`, sub: items.map((i) => i.name).join(', '), href: `/app/hr/moves?${kind === 'leave' ? 'k=leave&' : ''}id=${m.employee_id}`, when: m.day });
  return [
    { key: 'kadro-acik', group: tx('Human Resources'), level: 'r', title: tx('People are needed and not found yet'), owner: tx('Human Resources'), why: tx('The site waits for them within a week, or already does.'), rows: short.sort((a, b) => a.needed_on.localeCompare(b.needed_on)).map((o) => ({ label: `${o.number} · ${tx('{n} people', { n: o.people - found(o, cands) })} · ${o.title}`, sub: [place(o.project_id), o.owner_id ? people.name(o.owner_id) : ''].filter(Boolean).join(' · '), href: `/app/hr/recruitment?id=${o.id}`, when: o.needed_on })) },
    { key: 'aday-bekler', group: tx('Human Resources'), level: 'a', title: tx('Candidates wait for an answer'), owner: tx('Human Resources'), why: tx('Whoever hears nothing for a week starts somewhere else.'), rows: quiet.map(({ o, n }) => ({ label: `${o.number} · ${o.title}`, sub: tx('{n} wait for an answer', { n }), href: `/app/hr/recruitment?id=${o.id}` })) },
    { key: 'giris-eksik', group: tx('Human Resources'), level: 'r', title: tx('Started work, papers are missing'), owner: tx('Human Resources'), why: tx('Without the social security report and the health report nobody may start.'), rows: late(joins).map((x) => ({ ...x, items: x.items.filter((i) => PAPERS.includes(i.rule.code ?? '')) })).filter((x) => x.items.length && x.m.day <= today).map(row('join')) },
    { key: 'cikis-acik', group: tx('Human Resources'), level: 'a', title: tx('Left the company, something is still open'), owner: tx('Human Resources'), why: tx('Devices, beds and cards come back in the first days or not at all.'), rows: late(leaves).map(row('leave')) },
  ];
}
