import Link from 'next/link';
import { byNews, changeOf, costMoves, costNews, lookBacks, quiet, startDay, type Change } from '@/lib/changes';
import { loadClientChanges, loadCodeNames, loadCostRecords, loadFinishes, loadWords } from '@/lib/changes-server';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { monthLabel } from '@/lib/finance';
import { fmtDay, fmtNum, pctText } from '@/lib/format';
import { loadDecisions, loadLooks, loadRisks } from '@/lib/oversight-server';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import PrintButton from '../../vendor-suggest/PrintButton';
import { RISK_MOVE, daysText, signed } from '../parts';

/** The sheet for the table of the meeting: every project that has news, in words and figures. */
export default async function ChangesSheet(props: { searchParams: Promise<{ since?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst();
  const [projects, people, costs] = await Promise.all([loadProjects(supabase), loadPeople(supabase), loadCostRecords(supabase, addDays(today, -420).slice(0, 7))]);
  const since = lookBacks(today).includes(sp.since ?? '') ? sp.since! : startDay(today, costs);
  const [finishes, risks, looks, { list: decisions }, clients, words, names] = await Promise.all([loadFinishes(supabase, since), loadRisks(supabase), loadLooks(supabase, { from: addDays(today, -420) }), loadDecisions(supabase), loadClientChanges(supabase, since), loadWords(supabase, addDays(today, -200)), loadCodeNames(supabase)]);
  const records = { finishes, costs, risks, looks, decisions, clients, words }, list = projects.live.map((p) => changeOf(p.id, since, today, records)), home = changeOf(null, since, today, records);
  const news = [...list.filter((c) => !quiet(c)).sort(byNews), ...(quiet(home) ? [] : [home])], still = list.filter(quiet), name = (id: string) => (id ? projects.of(id)?.name ?? '—' : tx('The company'));
  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <tr className="align-top"><th className="w-[150px] py-1.5 pe-4 text-start text-[12px] font-medium text-muted">{label}</th><td className="py-1.5">{children}</td></tr>;
  return (
    <div className="mx-auto max-w-[900px] p-4 sm:p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex gap-2 print:hidden"><Link href={`/app/reports/changes?since=${since}`} className="btn-ghost">← {tx('Back to the list')}</Link><PrintButton label={tx('Print or save as PDF')} /></div>
      <h1 className="text-[22px] font-semibold leading-tight">{tx('What changed?')}</h1>
      <p className="mt-1 text-[13px] text-muted">{fmtDay(since)} – {fmtDay(today)}</p>
      <div className="mt-5 space-y-5">{news.map((c) => <section key={c.id || 'company'} className="break-inside-avoid border-t border-border pt-3">
        <h2 className="text-[16px] font-semibold">{name(c.id)}{c.id && <span className="ms-2 text-[12px] font-normal text-muted">{projects.of(c.id)?.job_no}</span>}</h2>
        {c.word && <p className="mt-1 text-[14px]">“{c.word.body}” <span className="text-[12px] text-muted">{people.name(c.word.written_by)}, {fmtDay(c.word.written_at)}</span></p>}
        <div className="overflow-x-auto print:overflow-visible"><table className="mt-1 w-full text-[13px]"><tbody>
          {c.finish?.is_now && <Row label={tx('End of the work')}>{end(c)}</Row>}
          {c.cost && costNews(c) && <Row label={tx('Expected cost, TRY')}><span className="tabular-nums">{fmtNum(c.cost.is.eac, 0)}, {signed(fmtNum(c.cost.delta, 0), c.cost.delta)} ({signed(pctText(fmtNum(c.cost.pct, 1)), c.cost.pct)}), {monthLabel(c.cost.was.period)} → {monthLabel(c.cost.is.period)}</span><span className="block text-muted">{costMoves(c.cost.was, c.cost.is).slice(0, 3).map((m) => `${names(c.id, m.code)} ${signed(fmtNum(m.delta, 0), m.delta)}`).join(' · ')}</span></Row>}
          {c.clients.length > 0 && <Row label={tx('Changes the client approved')}><ul>{c.clients.map((k) => <li key={k.id}>{k.title}: <span className="tabular-nums">{signed(fmtNum(k.amount, 0), k.amount)} {k.currency}</span>{k.days > 0 && `, ${tx('{n} more days', { n: k.days })}`}</li>)}</ul></Row>}
          {c.risks.length > 0 && <Row label={tx('Risks')}><ul>{c.risks.map((m) => <li key={m.risk.id}>{m.risk.title} <span className="text-muted">({RISK_MOVE[m.what]}{m.now ? `, ${fmtNum(m.now, 0)} ${m.risk.currency}` : ''})</span></li>)}</ul></Row>}
          {c.taken.length > 0 && <Row label={tx('Decisions taken')}><ul>{c.taken.map((d) => <li key={d.id}>{d.title} <span className="text-muted">({fmtDay(d.decided_on)}{d.status === 'rejected' && `, ${tx('not approved')}`})</span></li>)}</ul></Row>}
          {c.waiting.length + c.late.length > 0 && <Row label={tx('To decide or to do')}><ul>{c.waiting.map((d) => <li key={d.id}>{d.title} <span className="text-muted">({d.needed_on ? tx('needed by {d}', { d: fmtDay(d.needed_on) }) : tx('waits for a board')})</span></li>)}{c.late.map((d) => <li key={d.id}>{d.title} <span className="text-muted">({tx('{n} days late', { n: dayDiff(d.due_on!, today) })})</span></li>)}</ul></Row>}
        </tbody></table></div></section>)}</div>
      {!news.length && <p className="mt-6 text-[14px]">{tx('No date, cost, risk or decision of any project has moved since then.')}</p>}
      {still.length > 0 && news.length > 0 && <p className="mt-6 border-t border-border pt-3 text-[13px] text-muted">{tx('No change')}: {still.map((c) => name(c.id)).join(', ')}</p>}
    </div>
  );
  function end(c: Change) { const f = c.finish!; return <span className="tabular-nums">{c.days ? <><b>{fmtDay(f.is_now)}</b>, {daysText(c.days)}</> : <>{fmtDay(f.is_now)}, {tx('did not move')}</>}{f.planned && f.is_now! > f.planned && <span className="text-muted"> · {tx('{n} days behind the first plan', { n: dayDiff(f.planned, f.is_now!) })}</span>}</span>; }
}
