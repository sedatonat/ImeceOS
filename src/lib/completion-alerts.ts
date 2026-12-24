import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from './claims';
import { loadPeople } from './claims-server';
import { defectLate, isLate, isOpen, KIND_NAME, type Defect } from './completions';
import { loadBoard, loadDefects, loadProjects, loadSteps, loadWarranties, vendorNames } from './completions-server';
import { fmtDay } from './format';
import { tx } from './tx';
import type { Alert } from './alerts';

/** Alert center: signatures and commissioning steps whose day has passed, repairs a firm does not make, the end of a warranty time, weld tests owed and welders without a valid certificate (0143). */
export async function completionAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const projects = await loadProjects(s), all = loadBoard(s) /* also the base of the warranty times */, live = new Set(projects.live.map((p) => p.id)), job = (id: string) => projects.of(id)?.job_no ?? '';
  const [board, steps, defects, times, people, { data: lots }, { data: welders }] = await Promise.all([
    all.catch(() => ({ systems: [], cells: [] })), loadSteps(s).catch(() => []), loadDefects(s).catch(() => [] as Defect[]), loadWarranties(s, today, all).catch(() => []), loadPeople(s),
    s.from('v_qc_weld_lots').select('project_id, class_code, welder_id, owed').gt('owed', 0).order('owed', { ascending: false }).limit(500), s.from('qc_welders').select('id, stamp, name, cert_until, vendor_id').eq('active', true).limit(1000)]);
  const late = board.cells.filter((c) => isLate(c, today)).sort((a, b) => a.planned!.localeCompare(b.planned!)), sys = new Map(board.systems.map((x) => [x.id, x.name])), who = new Map((welders ?? []).map((w) => [w.id, w]));
  const missed = steps.filter((x) => live.has(x.project_id) && x.result !== 'pass' && x.planned_on < today).sort((a, b) => a.planned_on.localeCompare(b.planned_on)), broken = defects.filter((d) => defectLate(d, today) || (d.urgent && d.status === 'open')).sort((a, b) => (a.due_on ?? '').localeCompare(b.due_on ?? ''));
  const ends = times.filter((w) => w.final < w.systems && w.left <= 60), active = new Set((lots ?? []).map((l) => l.welder_id)), papers = (welders ?? []).filter((w) => w.cert_until && w.cert_until < addDays(today, 30) && (active.has(w.id) || w.cert_until < today)).sort((a, b) => a.cert_until!.localeCompare(b.cert_until!));
  const firm = await vendorNames(s, broken.map((d) => d.vendor_id));
  return [
    { key: 'sertifika-gec', group: tx('Handover'), level: 'r', title: tx('The day of a certificate has passed'), owner: tx('In charge of the certificate'), why: tx('Every day here is a day later at the handover.'), rows: late.map((c) => ({ label: `${job(c.sys.project_id)} · ${c.sys.name} · ${KIND_NAME[c.kind]}`, sub: [tx('{n} open items', { n: c.n }), c.owner ? people.name(c.owner) : ''].filter(Boolean).join(' · '), href: `/app/completions?p=${c.sys.project_id}&s=${c.sys.id}&k=${c.kind}`, when: c.planned ?? undefined })) },
    { key: 'adim-gec', group: tx('Handover'), level: 'a', title: tx('Commissioning step is late'), owner: tx('In charge of the step'), why: tx('Enter the result, or give it a new day.'), rows: missed.map((x) => ({ label: `${job(x.project_id)} · ${x.title}`, sub: [sys.get(x.system_id), people.name(x.owner_id)].filter(Boolean).join(' · '), href: `/app/completions/weeks?p=${x.project_id}&id=${x.id}`, when: x.planned_on })) },
    { key: 'garanti-kusur', group: tx('Handover'), level: 'r', title: tx('Warranty repair is late'), owner: tx('In charge of the repair'), why: tx('The client may let somebody else repair it and send us the bill.'), rows: broken.map((d) => ({ label: `${d.number} · ${d.title}`, sub: [job(d.project_id), firm(d.vendor_id)].filter(Boolean).join(' · '), href: `/app/completions/warranty?id=${d.id}`, when: d.due_on ?? d.reported_on })) },
    { key: 'garanti-biter', group: tx('Handover'), level: 'a', title: tx('Warranty time ends within 60 days'), owner: tx('Contracts'), why: tx('Walk with the client, close what is open, and ask for the final acceptance and the guarantee letters.'), rows: ends.map((w) => ({ label: `${job(w.project_id)} · ${projects.of(w.project_id)?.name ?? ''}`, sub: tx('{n} open defects', { n: defects.filter((d) => d.project_id === w.project_id && isOpen(d)).length }), href: `/app/completions/warranty?p=${w.project_id}`, when: w.until })) },
    { key: 'kaynak-test', group: tx('Quality'), level: 'a', title: tx('Weld tests owed'), owner: tx('Quality'), why: tx('A line cannot be pressed before the agreed share of every welder is tested.'), rows: (lots ?? []).map((l) => ({ label: `${job(l.project_id)} · ${who.get(l.welder_id)?.name ?? '—'}`, sub: tx('{c}: {n} tests owed', { c: l.class_code, n: l.owed }), href: `/app/qaqc/welds?p=${l.project_id}` })) },
    { key: 'kaynakci-belge', group: tx('Quality'), level: 'a', title: tx('Welder certificate is ending'), owner: tx('Quality'), why: tx('A joint welded without a valid certificate is not accepted.'), rows: papers.map((w) => ({ label: `${w.stamp} · ${w.name}`, sub: tx('until {d}', { d: fmtDay(w.cert_until) }), href: `/app/qaqc/welds?t=welders&welder=${w.id}`, when: w.cert_until! })) },
  ];
}
