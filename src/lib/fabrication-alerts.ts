import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { addDays, dayDiff } from './claims';
import { loadProjects } from './design-server';
import { fixText, gapWait, missing, verdict, WAIT_SAYS, type Piece } from './fabrication';
import { loadZones, loadZoneSums, PIECE } from './fabrication-server';
import { fetchAll } from './fetch-all';
import { byWeight, pending, traces, type Impact } from './impact';
import { tagOf } from './scaffolds';
import { loadScaffolds } from './scaffolds-server';
import { tx } from './tx';

/** Alert center: a crane that would wait, pieces that stand still or follow an old revision, a new revision nobody has judged, and scaffolds whose check is late (0163). */
export async function fabricationAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const rows = <T,>(q: () => any, key = 'id') => fetchAll<T>(q, key).then((r) => r.data, () => [] as T[]);
  const [zones, sums, held, changed, scaffolds, projects] = await Promise.all([loadZones(s).catch(() => []), loadZoneSums(s).catch(() => new Map()), rows<Piece>(() => s.from('v_fb_pieces').select(PIECE).or('fix.not.is.null,old.eq.true').neq('stage', 'set')),
    rows<Impact>(() => s.rpc('en_impact', { p_from: addDays(today, -60) }), 'document_id'), loadScaffolds(s).catch(() => []), loadProjects(s)]);
  const job = (id: string) => projects.of(id)?.job_no ?? '', crane = zones.filter((z) => z.crane_on && z.crane_on <= addDays(today, 10) && ['wait', 'part'].includes(verdict(sums.get(z.id)))), old = new Map<string, Piece[]>();
  for (const p of held) if (p.old) old.set(`${p.lot_id}${p.document_id}`, [...(old.get(`${p.lot_id}${p.document_id}`) ?? []), p]);
  return [
    { key: 'imalat-vinc', group: tx('Fabrication and erection'), level: 'r', title: tx('The crane is called and pieces are missing'), owner: tx('Site and workshop'), why: tx('A crane that waits is paid all the same. Move its day, or bring the missing piece first.'), rows: crane.map((z) => { const x = sums.get(z.id)!; return { label: `${job(z.project_id)} · ${z.name}`, sub: x.gap_fix ? tx('{n} pieces are missing, first {m}: needs a correction', { n: missing(x), m: x.gap_mark }) : tx('{n} pieces are missing, first {m}: {w}', { n: missing(x), m: x.gap_mark ?? '', w: WAIT_SAYS[gapWait(x)] }), href: `/app/fabrication/zones?id=${z.id}`, when: z.crane_on! }; }).sort((a, b) => a.when.localeCompare(b.when)) },
    { key: 'imalat-revizyon', group: tx('Fabrication and erection'), level: 'r', title: tx('Pieces are made to an older revision'), owner: tx('Workshop'), why: tx('What does not fit is noticed only when it hangs on the crane.'), rows: [...old.values()].map((ps) => ({ label: `${job(ps[0].project_id)} · ${ps[0].lot_title}`, sub: tx('{n} pieces to {a}, valid is {b}: {d}', { n: ps.length, a: ps[0].made_rev ?? '—', b: ps[0].valid_rev ?? '—', d: ps[0].doc_number ?? '' }), href: `/app/fabrication/pieces?p=${ps[0].project_id}&job=${ps[0].lot_id}&f=old`, when: ps[0].valid_on })) },
    { key: 'imalat-duzeltme', group: tx('Fabrication and erection'), level: 'a', title: tx('A piece has been waiting for its correction for days'), owner: tx('Workshop'), why: tx('One piece on the side can stop the whole row at the crane.'), rows: held.filter((p) => p.fix && p.fix_on && dayDiff(p.fix_on, today) > 3).sort((a, b) => a.fix_on!.localeCompare(b.fix_on!)).map((p) => ({ label: `${job(p.project_id)} · ${p.mark} · ${p.lot_title}`, sub: fixText(p.fix)!, href: `/app/fabrication/pieces?p=${p.project_id}&id=${p.id}`, when: p.fix_on })) },
    { key: 'revizyon-etki', group: tx('Design'), level: 'a', title: tx('A drawing was revised, and nobody has told those who follow the old one'), owner: tx('Design'), why: tx('Orders, pieces and inspections go on with the old one until somebody speaks up.'), rows: changed.filter((x) => pending(x) && x.pieces + x.orders + x.requests + x.checks + x.firms > 0).sort(byWeight).map((x) => ({ label: `${x.number} · ${x.title}`, sub: traces(x).join(' · '), href: `/app/design/impact?id=${x.document_id}`, when: x.on_day })) },
    { key: 'iskele-kontrol', group: tx('HSE'), level: 'r', title: tx('The check of a scaffold is late'), owner: tx('Site safety'), why: tx('Nobody may use it until somebody has looked at it.'), rows: scaffolds.filter((x) => tagOf(x, today) === 'late').sort((a, b) => a.next_on!.localeCompare(b.next_on!)).map((x) => ({ label: `${job(x.project_id)} · ${x.title}`, sub: `${x.number} · ${tx('{n} days late', { n: dayDiff(x.next_on!, today) })}`, href: `/app/site/scaffolds?id=${x.id}`, when: x.next_on })) },
  ];
}
