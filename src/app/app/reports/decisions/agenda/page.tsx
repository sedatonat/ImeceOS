import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DUTY, byDay, isLate, voters } from '@/lib/board';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { loadBoards, loadDecisions, loadMeetings } from '@/lib/oversight-server';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import PrintButton from '../../vendor-suggest/PrintButton';

const EVENTS: Record<string, () => string> = { lti: () => tx('accidents with lost days'), medical: () => tx('accidents with medical treatment'), first_aid: () => tx('first aid cases'), near_miss: () => tx('near misses'), property: () => tx('cases of damage'), observation: () => tx('observations') };

/** One sheet for the table: the agenda of a meeting, or a single decision with its signature lines. */
export default async function BoardSheet(props: { searchParams: Promise<{ m?: string; d?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst();
  const [boards, meetings, { list, signs }, people, { data: org }] = await Promise.all([loadBoards(supabase), loadMeetings(supabase), loadDecisions(supabase), loadPeople(supabase), supabase.from('organizations').select('name').limit(1).maybeSingle()]);
  const decision = sp.d ? list.find((d) => d.id === sp.d) : undefined, meeting = meetings.find((m) => m.id === (decision?.meeting_id ?? sp.m)), board = boards.find((b) => b.id === (decision?.board_id ?? meeting?.board_id));
  if (!board || (!decision && !meeting) || (decision && !decision.number)) notFound();
  const back = decision ? `/app/reports/decisions?id=${decision.id}` : `/app/reports/decisions?m=${meeting!.id}`, money = (a: number | null, c: string | null) => (a === null ? '' : `${fmtNum(a, 0)} ${c ?? ''}`);
  const head = <><div className="mb-6 flex gap-2 print:hidden"><Link href={back} className="btn-ghost">← {tx('Back')}</Link><PrintButton label={tx('Print or save as PDF')} /></div><p className="text-[12px] text-muted">{org?.name}</p><h1 className="mt-1 text-[22px] font-semibold leading-tight">{board.name}</h1></>;
  if (decision) {
    const votes = signs.filter((s) => s.decision_id === decision.id);
    return <div className="mx-auto max-w-[820px] p-4 sm:p-8 print:max-w-none print:p-0">{head}
      <dl className="mt-5 grid grid-cols-[170px_minmax(0,1fr)] gap-y-2 text-[14px]"><dt className="text-muted">{tx('Decision no.')}</dt><dd className="font-semibold">{decision.number}</dd><dt className="text-muted">{tx('Day of the decision')}</dt><dd>{fmtDay(decision.decided_on)}</dd>
        <dt className="text-muted">{tx('How it was decided')}</dt><dd>{decision.way === 'circulation' ? tx('By circulation, in writing') : tx('In the meeting, {p}', { p: meeting?.place || '—' })}</dd><dt className="text-muted">{tx('Topic')}</dt><dd>{decision.title}</dd></dl>
      <p className="mt-6 whitespace-pre-line text-[16px] leading-relaxed">{decision.body}</p>
      <div className="mt-10 grid grid-cols-2 gap-x-10 gap-y-14 sm:grid-cols-3">{votes.map((s) => { const m = board.members.find((x) => x.person_id === s.person_id); return <div key={s.person_id} className="border-t border-ink/60 pt-2 text-[13px]"><b className="block font-medium">{people.name(s.person_id)}</b><span className="text-muted">{[m ? DUTY[m.duty] : null, s.vote === 'against' ? tx('voted against') : null].filter(Boolean).join(' · ')}</span></div>; })}</div>
    </div>;
  }
  const m = meeting!, last = meetings.filter((x) => x.board_id === board.id && x.held && x.on_day < m.on_day).sort((a, b) => b.on_day.localeCompare(a.on_day))[0], since = last?.on_day ?? addDays(m.on_day, -(board.every_days ?? 31));
  const topics = list.filter((d) => d.board_id === board.id && (m.held ? d.meeting_id === m.id : d.status === 'waiting')).sort(byDay), open = list.filter((d) => d.board_id === board.id && d.status === 'decided' && d.meeting_id !== m.id).sort(byDay), done = list.filter((d) => d.board_id === board.id && d.status === 'done' && d.done_on! >= since && d.done_on! <= m.on_day);
  const events = board.kind === 'safety' && board.project_id ? (await supabase.from('hse_events').select('number, event_date, event_type, description, status').eq('project_id', board.project_id).gt('event_date', since).lte('event_date', m.on_day).order('event_date').limit(1000)).data ?? [] : null;
  const grave = (events ?? []).filter((e) => ['lti', 'medical', 'fatality'].includes(e.event_type) || (e.event_type === 'near_miss' && e.status !== 'closed')).slice(0, 12);
  return <div className="mx-auto max-w-[820px] p-4 sm:p-8 print:max-w-none print:p-0">{head}
    <p className="mt-1 text-[15px]">{[tx('Meeting of {d}', { d: fmtDay(m.on_day) }), m.place].filter(Boolean).join(' · ')}</p>
    {events && <><h2 className="mt-6 text-[15px] font-semibold">{tx('Since the last meeting ({d})', { d: fmtDay(since) })}</h2>
      <p className="mt-1.5 text-[14px]">{events.length ? Object.entries(EVENTS).map(([k, l]) => [events.filter((e) => e.event_type === k).length, l()] as const).filter(([n]) => n).map(([n, l]) => `${n} ${l}`).join(', ') + '.' : tx('Nothing was recorded.')}</p>
      {grave.length > 0 && <ul className="mt-2 list-disc space-y-1 ps-5 text-[14px]">{grave.map((e) => <li key={e.number}>{fmtDay(e.event_date)} · {e.description} <span className="text-muted">({e.number}{e.status !== 'closed' ? `, ${tx('still open')}` : ''})</span></li>)}</ul>}</>}
    <h2 className="mt-6 text-[15px] font-semibold">{tx('Agenda')}</h2>
    {topics.length ? <ol className="mt-2 list-decimal space-y-3 ps-5 text-[14px]">{topics.map((d) => <li key={d.id}><b className="font-medium">{d.title}</b>{d.amount !== null && <span> · {money(d.amount, d.currency)}</span>}{d.reason && <span className="block">{d.reason}</span>}<span className="block text-[12px] text-muted">{[tx('put forward by {who}', { who: people.name(d.asked_by) }), d.needed_on ? tx('needed by {d}', { d: fmtDay(d.needed_on) }) : null].filter(Boolean).join(' · ')}</span></li>)}</ol> : <p className="mt-1.5 text-[14px] text-muted">{tx('No topic is waiting.')}</p>}
    {open.length + done.length > 0 && <><h2 className="mt-6 text-[15px] font-semibold">{tx('What became of the earlier decisions')}</h2><div className="overflow-x-auto print:overflow-visible"><table className="tbl mt-2 w-full"><thead><tr><th>{tx('Decision')}</th><th className="sm:w-44">{tx('Carries it out')}</th><th className="sm:w-44">{tx('State')}</th></tr></thead>
      <tbody>{[...open, ...done].map((d) => <tr key={d.id}><td><span className="whitespace-nowrap text-muted">{d.number}</span> {d.title}{d.done_note && <span className="block text-[12px] text-muted">{d.done_note}</span>}</td><td>{people.name(d.owner_id)}</td><td>{d.status === 'done' ? tx('done on {d}', { d: fmtDay(d.done_on) }) : isLate(d, today) ? tx('{n} days late', { n: dayDiff(d.due_on!, today) }) : d.due_on ? tx('by {d}', { d: fmtDay(d.due_on) }) : '—'}</td></tr>)}</tbody></table></div></>}
    <h2 className="mt-6 text-[15px] font-semibold">{tx('Who was there')}</h2>
    <div className="overflow-x-auto print:overflow-visible"><table className="tbl mt-2 w-full"><thead><tr><th>{tx('Name and surname')}</th><th className="sm:w-36">{tx('Duty')}</th><th className="w-32 sm:w-52">{tx('Signature')}</th></tr></thead><tbody>{board.members.map((x) => <tr key={x.person_id}><td className="py-3">{people.name(x.person_id)}</td><td>{DUTY[x.duty]}</td><td /></tr>)}</tbody></table></div>
    <p className="mt-3 text-[12px] text-muted">{tx('{n} of {all} members make the board able to decide.', { n: Math.floor(voters(board).length / 2) + 1, all: voters(board).length })}</p>
  </div>;
}
