import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { byDay, isLate, rhythm, signState, tooLate } from './board';
import { addDays, dayDiff } from './claims';
import { CHECKS, CHECK_TITLE, CHECK_WHY } from './health';
import { loadBoards, loadDecisions, loadMeetings, loadRisks, loadSteps } from './oversight-server';
import { stepTitle } from './project-closing';
import { actionLate, lookDue } from './risks';
import { tx } from './tx';

/** Alert center: risks nobody looks at, topics and decisions of the boards, holes that stop approvals, late steps of a closing (0151). Everybody sees only what the rules of the records let through. */
export async function oversightAlerts(s: SupabaseClient, today: string, want: (...keys: string[]) => boolean): Promise<Alert[]> {
  const boardy = want('kurul-konu', 'kurul-karar', 'kurul-toplanti', 'kurul-imza');
  const [risks, boards, meetings, { list, signs }, steps, holes, { data: sites }] = await Promise.all([
    want('risk-bakis', 'risk-tedbir') ? loadRisks(s).catch(() => []) : [], boardy ? loadBoards(s).catch(() => []) : [], boardy ? loadMeetings(s, addDays(today, -400)).catch(() => []) : [], boardy ? loadDecisions(s).catch(() => ({ list: [], signs: [] })) : { list: [], signs: [] },
    want('kapanis-adim') ? loadSteps(s).catch(() => []) : [], want('veri-durdurur') ? s.from('dh_counts').select('day, key, n').gte('day', addDays(today, -2)).order('day', { ascending: false }).limit(60).then((r) => r.data ?? [], () => []) : [], s.from('projects').select('id, job_no, name').limit(500),
  ]);
  const site = new Map((sites ?? []).map((p) => [p.id as string, p])), place = (id: string | null) => (id ? site.get(id)?.name : null) ?? tx('The company'), board = new Map(boards.map((b) => [b.id, b])), days = (d: string) => tx('{n} days', { n: dayDiff(d, today) });
  const waiting = list.map((d) => { const b = board.get(d.board_id), t = b && tooLate(d, rhythm(b, meetings, today).next, today); return { d, b, t }; }).filter((x) => x.t).sort((x, y) => byDay(x.d, y.d));
  const stop = new Set(CHECKS.filter((c) => c.weight === 'stop').map((c) => c.key)), night = holes[0]?.day, meet = boards.filter((b) => b.is_active).map((b) => ({ b, r: rhythm(b, meetings, today) })).filter(({ r }) => r.late || r.open);
  const risk = (r: (typeof risks)[number], when: string) => ({ label: `${r.number} · ${r.title}`, sub: place(r.project_id), href: `/app/reports/risks?id=${r.id}`, when });
  return [
    { key: 'risk-bakis', group: tx('Reports'), level: 'a', title: tx('Nobody has looked at this risk'), owner: tx('Who looks after the risk'), why: tx('A list that nobody looks at does not warn anybody.'), rows: risks.filter((r) => lookDue(r, today)).sort((a, b) => a.review_on.localeCompare(b.review_on)).map((r) => risk(r, r.review_on)) },
    { key: 'risk-tedbir', group: tx('Reports'), level: 'a', title: tx('A measure against a risk is late'), owner: tx('Who looks after the risk'), why: tx('The risk stays as big as it was until the measure is carried out.'), rows: risks.filter((r) => actionLate(r, today)).map((r) => ({ ...risk(r, r.action_due!), sub: [place(r.project_id), r.action].filter(Boolean).join(' · ') })) },
    { key: 'kurul-konu', group: tx('Reports'), level: 'r', title: tx('A topic cannot wait for the next meeting'), owner: tx('Secretary of the board'), why: tx('Bring the meeting forward, or collect the approvals in writing.'), rows: waiting.map(({ d, b, t }) => ({ label: d.title, sub: [b!.name, t === 'passed' ? tx('its day has passed') : tx('the board meets later')].join(' · '), href: `/app/reports/decisions?id=${d.id}`, when: d.needed_on })) },
    { key: 'kurul-karar', group: tx('Reports'), level: 'a', title: tx('A decision has not been carried out'), owner: tx('Who carries it out'), why: tx('It was decided, its day has passed, and nobody has reported back.'), rows: list.filter((d) => isLate(d, today)).sort(byDay).map((d) => ({ label: `${d.number} · ${d.title}`, sub: days(d.due_on!), href: `/app/reports/decisions?id=${d.id}`, when: d.due_on })) },
    { key: 'kurul-toplanti', group: tx('Reports'), level: 'a', title: tx('A board has missed its meeting'), owner: tx('Secretary of the board'), why: tx('The law sets the rhythm of OHS committees; an inspector asks for the minutes.'), rows: meet.map(({ b, r }) => ({ label: b.name, sub: r.open ? tx('nobody wrote what became of the meeting') : tx('{n} days late', { n: r.late }), href: `/app/reports/decisions${r.open ? `?m=${r.open.id}` : `?m=new&b=${b.id}`}`, when: r.open?.on_day ?? r.due })) },
    { key: 'kurul-imza', group: tx('Reports'), level: 'b', title: tx('Signatures are missing in the decision book'), owner: tx('Secretary of the board'), why: tx('A bank, a notary or a court asks for the signed page.'), rows: list.map((d) => ({ d, g: signState(d, signs, board.get(d.board_id), today) })).filter((x) => x.g.old).map(({ d, g }) => ({ label: `${d.number} · ${d.title}`, sub: tx('{n} signatures missing', { n: g.missing.length }), href: `/app/reports/decisions?id=${d.id}`, when: d.decided_on })) },
    { key: 'veri-durdurur', group: tx('Master data'), level: 'r', title: tx('A hole in the master data stops work'), owner: tx('Who keeps the master data'), why: tx('Nobody gets a message about it; the work simply stands still.'), rows: holes.filter((h) => h.day === night && h.n > 0 && stop.has(h.key)).map((h) => ({ label: `${CHECK_TITLE[h.key]} · ${h.n}`, sub: CHECK_WHY[h.key], href: `/app/master-data/health?k=${h.key}` })) },
    { key: 'kapanis-adim', group: tx('Master data'), level: 'a', title: tx('A step of a project closing is late'), owner: tx('Owner of the step'), why: tx('Guarantees and retentions stay with the client until the last step is done.'), rows: steps.filter((x) => x.status === 'open' && x.due_on && x.due_on < today).map((x) => ({ label: `${site.get(x.project_id)?.job_no ?? ''} · ${stepTitle(x)}`, sub: days(x.due_on!), href: `/app/projects/closing?p=${x.project_id}`, when: x.due_on })) },
  ];
}
