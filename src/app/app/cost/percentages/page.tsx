import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Bar, Empty, Pill, Section, type Tone } from '@/components/ui';
import { todayIst } from '@/lib/day';
import { evm, evmTotal } from '@/lib/evm';
import { leafRows, loadCost, loadProjects, loadRevenue, resolveCur, rollup, thisMonth, totals } from '@/lib/finance';
import { fmtDay, fmtNum, pctText } from '@/lib/format';
import { readings, share, timePassed, type PctKey, type Pcts, type Reading } from '@/lib/percentages';
import { actualProject, plannedProject } from '@/lib/schedule';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { CostNav, N0, ProjectBar } from '../nav';

const P1 = (v: number | null) => (v === null ? '—' : pctText(fmtNum(v, 1)));

/** Which percentage? The same project, seven figures, each a part of another whole. Nothing is typed here. */
export default async function Percentages({ searchParams: sp }: { searchParams: { p?: string; pb?: string } }) {
  const { supabase } = await requireActive(), { projects, pid, project } = await loadProjects(supabase, sp.p);
  if (!pid) return <div className="p-4 text-sm text-muted sm:p-6">{tx('No projects.')}</div>;
  const today = todayIst(), C = await resolveCur(supabase, pid, sp.pb, null);
  const [cost, rev, { data: sch }, { data: eot }, { data: finals }] = await Promise.all([
    loadCost(supabase, pid, null, C.cur), loadRevenue(supabase, pid, C.cur), supabase.from('pl_schedules').select('id').eq('project_id', pid).order('created_at').limit(1),
    supabase.from('fin_change_events').select('eot_granted_days').eq('project_id', pid).gt('eot_granted_days', 0).neq('status', 'void').limit(1000), supabase.rpc('fin_final_list')]);
  const { data: acts } = sch?.[0] ? await supabase.from('pl_activities').select('id, weight, start_date, finish_date, bl_start, bl_finish, progress').eq('schedule_id', sch[0].id).order('id').limit(3000) : { data: [] as any[] };
  const A = (acts ?? []).map((a: any) => ({ id: a.id, weight: a.weight, start: a.start_date, finish: a.finish_date, bl_start: a.bl_start, bl_finish: a.bl_finish, progress: a.progress }));
  const T = totals(rollup(cost)), E = evmTotal(leafRows(cost).filter((r) => r.rb || r.act).map((r) => evm({ bac: r.rb, ac: r.act, pct: r.fc?.pct_complete === null || r.fc?.pct_complete === undefined ? null : Number(r.fc.pct_complete), start: r.fc?.start_month ?? null, end: r.fc?.end_month ?? null, curve: r.fc?.curve, asOf: thisMonth() })));
  const k = rev.contracts[0] as any, granted = (eot ?? []).reduce((a, e) => a + Number(e.eot_granted_days), 0), end = k?.end_date ? new Date(Date.parse(k.end_date) + granted * 864e5).toISOString().slice(0, 10) : null;
  const subs = ((finals ?? []) as any[]).filter((f) => f.project_id === pid), subWork = subs.length && subs.every((f) => f.currency === subs[0].currency) ? { part: subs.reduce((a, f) => a + Number(f.work), 0), whole: subs.reduce((a, f) => a + Number(f.value) + Number(f.changes), 0), cur: subs[0].currency as string } : null;
  const v: Pcts = { time: timePassed(k?.start_date, k?.end_date, today, granted), plan: A.length ? Math.round(plannedProject(A, today) * 10) / 10 : null, done: A.length ? Math.round(actualProject(A) * 10) / 10 : null, earned: share(E.ev, E.bac), billed: share(rev.billedWork, rev.original + rev.approvedCo), subs: subWork ? share(subWork.part, subWork.whole) : null, spent: share(T.act, T.eac) };
  const of = (part: number, whole: number, cur = C.cur) => tx('{a} of {b} {c}', { a: N0(part), b: N0(whole), c: cur });
  const ROWS: { k: PctKey; name: string; tone: Tone; what: string; now: string; use: string; href: string }[] = [
    { k: 'time', name: tx('Time passed'), tone: 'muted', what: tx('Days gone, of the days in the contract'), now: k?.start_date && end ? `${fmtDay(k.start_date)} – ${fmtDay(end)}${granted ? ` (${tx('{n} days added', { n: granted })})` : ''}` : tx('the contract has no dates'), use: tx('To see whether the rest of the time is enough'), href: '/app/contracts/terms' },
    { k: 'plan', name: tx('Where the programme should be'), tone: 'muted', what: tx('Work planned until today, of all work, weighted'), now: tx('{n} activities', { n: A.length }), use: tx('Only as the ruler for the next line'), href: `/app/planning?p=${pid}` },
    { k: 'done', name: tx('Work done'), tone: 'ok', what: tx('Work really finished, of all work, weighted'), now: tx('{n} activities', { n: A.length }), use: tx('When the client or the board asks how far the project is'), href: `/app/planning?p=${pid}` },
    { k: 'earned', name: tx('Earned value'), tone: 'ok', what: tx('Budget of the finished work, of the whole budget'), now: of(E.ev ?? 0, E.bac), use: tx('To compare the work with its cost'), href: `/app/cost/earned-value?p=${pid}` },
    { k: 'billed', name: tx('Billed to the client'), tone: 'info', what: tx('Approved bills without VAT, of the contract with its approved changes'), now: of(rev.billedWork, rev.original + rev.approvedCo) + (rev.billedAt ? ` · ${tx('up to {d}', { d: fmtDay(rev.billedAt) })}` : ''), use: tx('For the money we can expect'), href: `/app/cost/client-payments?p=${pid}` },
    { k: 'subs', name: tx('Billed by the subcontractors'), tone: 'info', what: tx('Work in their progress payments, of their contracts'), now: subWork ? of(subWork.part, subWork.whole, subWork.cur) : tx('no subcontract'), use: tx('For the money we owe'), href: `/app/cost/progress-payments?p=${pid}` },
    { k: 'spent', name: tx('Cost spent'), tone: 'gold', what: tx('Cost until today, of the cost expected at the end'), now: of(T.act, T.eac), use: tx('For the revenue in the books at year end'), href: `/app/cost?p=${pid}` },
  ];
  const say = readings(v, { contract: rev.original + rev.approvedCo, cost: T.eac }), SAY: Record<Reading['k'], (r: Reading) => string> = {
    behind: (r) => tx('The work is {n} points behind its programme.', { n: fmtNum(r.points, 1) }), ahead: (r) => tx('The work is {n} points ahead of its programme.', { n: fmtNum(r.points, 1) }),
    unbilled: (r) => tx('{n} points of finished work are not billed yet: about {a} {c}. Look at the next bill and at changes the client has not approved.', { n: fmtNum(r.points, 1), a: N0(r.amount), c: C.cur }),
    overbilled: (r) => tx('The bills run {n} points ahead of the work: about {a} {c}. The client may cut the next one.', { n: fmtNum(r.points, 1), a: N0(r.amount), c: C.cur }),
    subs_ahead: (r) => tx('The subcontractors have billed {n} points more than the project has done. Check the measured quantities before the next approval.', { n: fmtNum(r.points, 1) }),
    cost_ahead: (r) => tx('The cost runs {n} points ahead of the work it paid for: about {a} {c}.', { n: fmtNum(r.points, 1), a: N0(r.amount), c: C.cur }),
    cost_behind: (r) => tx('The cost is {n} points behind the work: invoices may be missing, about {a} {c}.', { n: fmtNum(r.points, 1), a: N0(r.amount), c: C.cur }) };
  const seen = Object.values(v).filter((x): x is number => x !== null);
  return (
    <div>
      <PageHead title={tx('How far is the project: which percentage?')} kicker={project ? `${project.job_no} · ${project.name}` : undefined} sub={tx('Every department gives another figure, and each is right: each is a part of another whole. Name the whole when you say the percentage.')} />
      <CostNav at="/app/cost/percentages" p={pid} pb={C.pb} />
      <div className="space-y-4 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} cur={C} />
        {!seen.length ? <div className="card"><Empty title={tx('Nothing to compare yet')} text={tx('The project has no contract dates, no programme and no cost.')} /></div> : <>
          <Section pad={false} title={seen.length > 1 ? tx('From {a} to {b}: the same project on the same day', { a: P1(Math.min(...seen)), b: P1(Math.max(...seen)) }) : tx('The figures of today')}>
            <ul className="divide-y divide-border">{ROWS.map((r) => (
              <li key={r.k} className="grid gap-x-5 gap-y-2 px-4 py-3 sm:grid-cols-[210px_minmax(0,1fr)] lg:grid-cols-[210px_minmax(0,1fr)_300px] lg:items-center">
                <div className="flex items-baseline justify-between gap-3 sm:block"><Link href={r.href} className="text-[14px] font-semibold hover:underline">{r.name}</Link><div className="text-[20px] font-semibold tabular-nums sm:mt-0.5">{P1(v[r.k])}</div></div>
                <div className="min-w-0"><Bar value={Math.min(100, v[r.k] ?? 0)} tone={r.tone} h={10} /><p className="mt-2 text-[13px]">{r.what}</p><p className="text-[12px] tabular-nums text-muted">{r.now}</p></div>
                <p className="text-[13px] text-muted sm:col-start-2 lg:col-start-auto">{r.use}</p>
              </li>))}</ul>
          </Section>
          <Section title={tx('What the gaps say')}>{!say.length ? <p className="text-[13px]"><Pill tone="ok">{tx('fits')}</Pill> {tx('The figures lie close together. Bills and invoices follow the work by a few weeks, a small gap is normal.')}</p> :
            <ul className="space-y-3">{say.map((r) => <li key={r.k} className="flex items-start gap-3 text-[13px]"><span className="mt-0.5 shrink-0"><Pill tone={r.bad ? 'warn' : 'ok'}>{tx('{n} points', { n: fmtNum(r.points, 1) })}</Pill></span><span>{SAY[r.k](r)}</span></li>)}</ul>}</Section>
        </>}
      </div>
    </div>
  );
}
