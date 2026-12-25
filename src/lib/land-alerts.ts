import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { addDays, dayDiff } from './claims';
import { loadProjects } from './design-server';
import { fmtDay } from './format';
import { kmText, vowState, waitsLong, wayOf } from './land';
import { loadComplaints, loadFronts, loadParcels, loadVows } from './land-server';
import { chainOf } from './permits';
import { loadPermits, loadSets } from './permits-server';
import { daysLeft, stayState } from './stays';
import { loadStays } from './stays-server';
import { loadHolidays } from './supply-gaps-server';
import { tx } from './tx';

/** Alert center: a crew that reaches land we do not have, promises and answers to neighbours that are late, papers that hold up an occupancy permit, machines abroad whose permit ends (0164). */
export async function landAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const [parcels, fronts, vows, complaints, sets, papers, stays, projects, off] = await Promise.all([loadParcels(s).catch(() => []), loadFronts(s).catch(() => []), loadVows(s).catch(() => []), loadComplaints(s).catch(() => []), loadSets(s).catch(() => []), loadPermits(s).catch(() => new Map()), loadStays(s).catch(() => []), loadProjects(s), loadHolidays(s, addDays(today, -200), addDays(today, 200))]);
  const job = (id: string) => projects.of(id)?.job_no ?? '';
  const stops = fronts.filter((f) => !f.closed_on).map((f) => ({ f, w: wayOf(f, parcels, off, today) })).filter((x) => x.w.stop && x.w.stop.on <= addDays(today, 30)).sort((a, b) => a.w.stop!.on.localeCompare(b.w.stop!.on));
  const chains = sets.map((x) => ({ x, c: chainOf(papers.get(x.id) ?? [], today, x.target_on) })).filter(({ c }) => !c.done && ((c.late ?? 0) > 0 || c.steps.some((p) => p.state === 'over' && p.decides)));
  return [
    { key: 'arazi-durur', group: tx('Land and neighbours'), level: 'r', title: tx('A crew reaches land that is not free'), owner: tx('Land office and site'), why: tx('Get the parcel first, or move the crew before it stands still.'), rows: stops.map(({ f, w }) => ({ label: `${job(f.project_id)} · ${f.name}`, sub: tx('{km}: parcel {p}, {d}', { km: kmText(w.stop!.km), p: w.stop!.parcel.name, d: fmtDay(w.stop!.on) }), href: `/app/land?p=${f.project_id}&crew=${f.id}` })) },
    { key: 'arazi-soz', group: tx('Land and neighbours'), level: 'r', title: tx('A promise to an owner or neighbour is late'), owner: tx('Land office'), why: tx('One broken promise closes the next ten doors.'), rows: vows.filter((v) => vowState(v, today) === 'late').sort((a, b) => a.due_on!.localeCompare(b.due_on!)).map((v) => ({ label: `${job(v.project_id)} · ${v.what}`, sub: tx('since {d}', { d: fmtDay(v.due_on) }), href: `/app/land/promises?id=${v.id}` })) },
    { key: 'komsu-cevap', group: tx('Land and neighbours'), level: 'a', title: tx('A neighbour still waits for an answer'), owner: tx('Land office'), why: tx('Whoever gets no answer goes to the municipality or to court.'), rows: complaints.filter((c) => waitsLong(c, today)).sort((a, b) => a.answer_by.localeCompare(b.answer_by)).map((c) => ({ label: `${c.number} · ${c.what}`, sub: tx('{n} days late', { n: dayDiff(c.answer_by, today) }), href: `/app/land/complaints?id=${c.id}` })) },
    { key: 'iskan-gec', group: tx('Commissioning and handover'), level: 'a', title: tx('The occupancy permit will not be there in time'), owner: tx('Whoever looks after the permits'), why: tx('Flats cannot be handed over without it, and penalties begin to run.'), rows: chains.sort((a, b) => (b.c.late ?? 0) - (a.c.late ?? 0)).map(({ x, c }) => ({ label: `${job(x.project_id)} · ${x.title}`, sub: c.key ? tx('Now the day hangs on: {t}', { t: c.key.p.title }) : undefined, href: `/app/completions/occupancy?set=${x.id}` })) },
    { key: 'gecici-izin', group: tx('Logistics'), level: 'r', title: tx('A machine abroad has to leave or get more days'), owner: tx('Customs'), why: tx('After the last day the deposit is lost and the duty falls due.'), rows: stays.filter((x) => ['late', 'soon'].includes(stayState(x, today))).map((x) => { const n = daysLeft(x, today); return { label: `${x.number} · ${x.title}`, sub: n < 0 ? tx('{n} days too long', { n: -n }) : tx('{n} days left', { n }), href: `/app/shipments/permits?id=${x.id}` }; }) },
  ];
}
