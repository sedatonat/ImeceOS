import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { addDays } from './claims';
import { vendorNames } from './completions-server';
import { loadDaySites, nextDay } from './day-plan-server';
import { loadProjects } from './design-server';
import { addMonths, monthLabel } from './finance';
import { fmtDay, fmtNum, fmtTime } from './format';
import { manState, STATE } from './man-days';
import { loadManMonths } from './man-days-server';
import { open, trainingState } from './papers';
import { loadGaps, loadPapers, loadTrainings } from './papers-server';
import { loadReadDocs } from './reads-server';
import { loadRotationSites } from './rotation-server';
import { booksFit, missing } from './severance';
import { loadBurden } from './severance-server';
import { tx } from './tx';

/** From this hour on a site without a plan for the next working day is an alert, and from this day of the month on severance that is not booked. */
const AFTERNOON = 13, BOOKED_BY = 10;

/** Alert center: plan of tomorrow, papers, trainings, journeys home, severance, man-days of the firms, documents nobody confirmed (0168). */
export async function crewAlerts(s: SupabaseClient, today: string, want: (key: string) => boolean): Promise<Alert[]> {
  const late = Number(fmtTime(new Date()).slice(0, 2)) >= AFTERNOON, end = addDays(`${today.slice(0, 7)}-01`, -1), papersToo = want('evrak-bitti') || want('egitim-sonuc');
  const [day, gaps, papers, trainings, sites, burden, months, reads, projects] = await Promise.all([
    want('yarin-plan') && late ? nextDay(s, today) : '', want('evrak-bitti') ? loadGaps(s).catch(() => []) : [], papersToo ? loadPapers(s, true).catch(() => []) : [], want('egitim-sonuc') ? loadTrainings(s, addDays(today, -60)).catch(() => []) : [], want('rotasyon') ? loadRotationSites(s).catch(() => []) : [],
    want('kidem') && Number(today.slice(8)) >= BOOKED_BY ? loadBurden(s, end).catch(() => []) : [], want('adam-gun') ? loadManMonths(s, addMonths(today.slice(0, 7), -2)).catch(() => []) : [], want('okundu') ? loadReadDocs(s).catch(() => []) : [], loadProjects(s)]);
  const plans = day ? await loadDaySites(s, day).catch(() => []) : [], site = (id: string | null) => projects.of(id)?.name ?? tx('Head office'), paper = new Map(papers.map((p) => [p.id, p.name]));
  const without = [...new Set(gaps.filter((g) => open(g) > 0).map((g) => g.project_id))].map((id) => ({ id, list: gaps.filter((g) => g.project_id === id && open(g) > 0).sort((a, b) => open(b) - open(a)) })).map((x) => ({ ...x, n: x.list.reduce((a, g) => a + open(g), 0) })).sort((a, b) => b.n - a.n);
  const apart = months.map((m) => ({ m, st: manState(m) })).filter((x) => x.m.vendor_id && (x.st === 'more' || x.st === 'gate')), firm = await vendorNames(s, apart.map((x) => x.m.vendor_id));
  return [
    { key: 'yarin-plan', group: tx('Site'), level: 'a', title: tx('A site has no plan for the next working day'), owner: tx('Site management'), why: tx('Machines, permits and concrete are arranged by it; in the morning it is too late.'), rows: plans.filter((p) => !p.sent_at).map((p) => ({ label: site(p.project_id), sub: p.plan_id ? tx('the plan for {d} is written, but not shared', { d: fmtDay(day) }) : tx('no plan for {d} yet', { d: fmtDay(day) }), href: `/app/site/tomorrow?p=${p.project_id}`, when: null })) },
    { key: 'evrak-bitti', group: tx('Human Resources'), level: 'r', title: tx('People work without a valid paper'), owner: tx('Human Resources'), why: tx('Until it is renewed they may not do that work; after an accident the company answers for it.'), rows: without.map((x) => ({ label: site(x.id), sub: x.list.slice(0, 3).map((g) => `${open(g)} ${paper.get(g.paper_id) ?? ''}`).join(', '), href: `/app/hr/training?p=${x.id ?? 'office'}`, when: null })) },
    { key: 'egitim-sonuc', group: tx('Human Resources'), level: 'a', title: tx('A training is over, and nobody entered who came'), owner: tx('Human Resources'), why: tx('The papers become valid only when the list is entered.'), rows: trainings.filter((t) => trainingState(t, today) === 'late').map((t) => ({ label: paper.get(t.paper_id) ?? '', sub: `${site(t.project_id)} · ${tx('{n} people', { n: t.people.length })}`, href: `/app/hr/training?t=${t.id}`, when: t.day })) },
    { key: 'rotasyon', group: tx('Human Resources'), level: 'a', title: tx('Journeys home that have to be arranged'), owner: tx('Human Resources'), why: tx('Who waits too long for the way home leaves the job, and tickets get dearer every week.'), rows: sites.filter((x) => x.over + x.late_back + x.no_ticket > 0).map((x) => ({ label: site(x.project_id), sub: [x.over ? tx('{n} should be at home', { n: x.over }) : '', x.late_back ? tx('{n} not back', { n: x.late_back }) : '', x.no_ticket ? tx('{n} without a ticket', { n: x.no_ticket }) : ''].filter(Boolean).join(', '), href: `/app/hr/rotation?p=${x.project_id}`, when: null })) },
    { key: 'kidem', group: tx('Finance'), level: 'b', title: tx('Severance that was earned is not in the books'), owner: tx('Accounting'), why: tx('The cost of the month is too low until the voucher is posted.'), rows: burden.filter((b) => !booksFit(b)).map((b) => ({ label: site(b.project_id), sub: tx('{n} TRY apart on {d}', { n: fmtNum(missing(b), 0), d: fmtDay(end) }), href: `/app/payroll/severance?d=${end}`, when: end })) },
    { key: 'adam-gun', group: tx('Site'), level: 'a', title: tx('Man-days of a firm do not agree'), owner: tx('Site management'), why: tx('Before the payment it is a question of names; after it nobody gives anything back.'), rows: apart.map(({ m, st }) => ({ label: `${firm(m.vendor_id) ?? '—'} · ${site(m.project_id)}`, sub: `${monthLabel(m.month)} · ${STATE[st]}: ${st === 'more' ? tx('list {a}, timesheet {b}', { a: fmtNum(m.claim!, 0), b: fmtNum(m.sheet, 0) }) : tx('gate {a}, timesheet {b}', { a: fmtNum(m.gate!, 0), b: fmtNum(m.sheet_gate!, 0) })}`, href: `/app/site/man-days?m=${m.month}&s=${m.project_id}&v=${m.vendor_id}`, when: null })) },
    { key: 'okundu', group: tx('Documents'), level: 'a', title: tx('People have not confirmed a document in time'), owner: tx('Document control'), why: tx('Who does not know the new revision works by the old one.'), rows: reads.filter((r) => r.late > 0).map((r) => ({ label: r.title, sub: `${r.number} · ${tx('{n} of {m} are late', { n: r.late, m: r.need })}`, href: `/app/dcc/read?d=${r.document_id}`, when: r.due_on })) },
  ];
}
