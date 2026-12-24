import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { addDays } from './claims';
import { lateToPass, lateToSign, silent, type Ticket } from './site-day';
import { loadCrews, loadTalks } from './site-day-server';
import { tx } from './tx';

/** Alert center: tickets nobody signed, signed work nobody claimed, crews that heard no talk for a week (0147). */
export async function siteDayAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const [tickets, crews, talks, projects] = await Promise.all([
    s.from('st_tickets').select('id, number, project_id, work, work_date, status').in('status', ['open', 'signed', 'refused']).order('work_date').limit(1000).then((r) => (r.data ?? []) as Pick<Ticket, 'id' | 'number' | 'project_id' | 'work' | 'work_date' | 'status'>[]),
    loadCrews(s).catch(() => []), loadTalks(s, addDays(today, -6)).catch(() => []), s.from('projects').select('id, name').then((r) => new Map((r.data ?? []).map((p) => [p.id as string, p.name as string]))),
  ]);
  const row = (t: (typeof tickets)[number]) => ({ label: `${t.number} · ${projects.get(t.project_id) ?? ''}`, sub: t.work, href: `/app/site/extra?id=${t.id}`, when: t.work_date });
  const quiet = silent(crews, talks, today), sites = [...new Set(quiet.map((c) => c.project_id))].map((id) => ({ id, none: quiet.filter((c) => c.project_id === id), all: crews.filter((c) => c.project_id === id).length })).sort((a, b) => b.none.length - a.none.length);
  return [
    { key: 'ekis-imza', group: tx('Site operations'), level: 'r', title: tx('An extra-work ticket is not signed'), owner: tx('Site chief'), why: tx('After a few days nobody remembers the hours, and nobody signs.'), rows: tickets.filter((t) => lateToSign(t, today)).map(row) },
    { key: 'ekis-fiyat', group: tx('Site operations'), level: 'a', title: tx('Extra work is done but not claimed'), owner: tx('Contracts · cost control'), why: tx('The notice period in the contract runs from the day of the work.'), rows: tickets.filter((t) => lateToPass(t, today)).map(row) },
    { key: 'isg-konusma', group: tx('HSE'), level: 'a', title: tx('Crews without a toolbox talk for a week'), owner: tx('HSE officer'), why: tx('Ten minutes keep the risks of the day in mind, and an inspection asks for the record.'), rows: sites.map((x) => ({ label: projects.get(x.id) ?? '', sub: tx('{n} of {m} crews: {l}', { n: x.none.length, m: x.all, l: x.none.slice(0, 4).map((c) => c.crew).join(', ') + (x.none.length > 4 ? ', …' : '') }), href: `/app/site/talks?p=${x.id}`, when: null })) },
  ];
}
