import type { SupabaseClient } from '@supabase/supabase-js';
import { tx } from './tx';
import { loadPeople } from './claims-server';
import { ifaceLate, isReady, mustCollect } from './design';
import { loadDocs, loadInterfaces, loadPrints, loadProjects, loadWorks } from './design-server';
import type { Alert } from './alerts';

/** Alert center: old paper copies still on site, works that start without their drawings, information one discipline still owes another (0142). */
export async function designAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const projects = await loadProjects(s), ids = projects.live.map((p) => p.id);
  const [prints, docs, faces, people] = await Promise.all([loadPrints(s).catch(() => []), loadDocs(s, ids).catch(() => []), loadInterfaces(s).catch(() => []), loadPeople(s)]);
  const works = docs.length ? await loadWorks(s, ids, docs, today, 14).catch(() => []) : [], job = (id: string) => projects.of(id)?.job_no ?? '';
  const old = prints.filter(mustCollect), wait = works.filter((w) => w.docs.length && w.ready < w.docs.length), late = faces.filter((i) => ifaceLate(i, today)).sort((a, b) => a.needed_on.localeCompare(b.needed_on));
  return [
    { key: 'eski-baski', group: tx('Documents'), level: 'r', title: tx('Old print still on site'), owner: tx('Document control'), why: tx('Whoever builds from it builds it twice.'), rows: old.map((p) => ({ label: `${p.number} · ${p.title}`, sub: [tx('Rev {a} is out, Rev {b} is valid', { a: p.rev, b: p.valid_rev ?? '—' }), p.location_name ?? p.place, p.holder].filter(Boolean).join(' · '), href: `/app/dcc/prints?p=${p.project_id}&t=old`, when: p.valid_since ?? undefined })) },
    { key: 'is-cizim', group: tx('Design'), level: 'r', title: tx('Work starts within 14 days, drawing not finished'), owner: tx('Design'), why: tx('The crew comes and has nothing to build from.'), rows: wait.map((w) => ({ label: `${job(w.project_id)} · ${w.name}`, sub: w.docs.filter((d) => !isReady(d)).map((d) => d.title).slice(0, 3).join(', '), href: `/app/design/list?p=${w.project_id}&activity=${w.id}`, when: w.start })) },
    { key: 'arayuz-gec', group: tx('Design'), level: 'a', title: tx('Information between disciplines is late'), owner: tx('Who gives it'), why: tx('The other discipline cannot go on without it.'), rows: late.map((i) => ({ label: `${i.number} · ${i.title}`, sub: `${job(i.project_id)} · ${people.name(i.giver_id)}`, href: `/app/design/interfaces?id=${i.id}`, when: i.needed_on })) },
  ];
}
