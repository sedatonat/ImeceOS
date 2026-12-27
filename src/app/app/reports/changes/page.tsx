import Link from 'next/link';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarClock, Gavel, Printer, ShieldAlert, WalletCards } from 'lucide-react';
import { Empty, Field, Pill, Section, SidePanel, Stat, StatGrid, Timeline, type Tone } from '@/components/ui';
import { shortMoney } from '@/lib/cash-weeks';
import { byNews, changeOf, costMoves, costNews, countRisks, lookBacks, quiet, startDay, type Change, type RiskMove } from '@/lib/changes';
import { loadClientChanges, loadCodeNames, loadCostRecords, loadFinishes, loadMoved, loadWords } from '@/lib/changes-server';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { istDay, todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fxTo, monthLabel } from '@/lib/finance';
import { fmtDay, fmtNum, pctText } from '@/lib/format';
import { loadDecisions, loadLooks, loadRisks } from '@/lib/oversight-server';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { saveWord } from './actions';
import { RISK_MOVE, RISK_TONE, daysText, signed } from './parts';

type SP = { since?: string; p?: string };

/** Between two meetings: what moved in every project, with the reason one click away. */
export default async function Changes(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive(), today = todayIst(), back = lookBacks(today);
  const [projects, people, rights, fx, costs] = await Promise.all([loadProjects(supabase), loadPeople(supabase), loadRights(supabase, 'rapor'), fxTo(supabase, 'TRY'), loadCostRecords(supabase, addDays(today, -420).slice(0, 7))]);
  const since = back.includes(sp.since ?? '') ? sp.since! : startDay(today, costs);
  const [finishes, risks, looks, { list: decisions }, clients, words, names] = await Promise.all([loadFinishes(supabase, since), loadRisks(supabase), loadLooks(supabase, { from: addDays(today, -420) }), loadDecisions(supabase), loadClientChanges(supabase, since), loadWords(supabase, addDays(today, -200)), sp.p ? loadCodeNames(supabase) : null]);
  const records = { finishes, costs, risks, looks, decisions, clients, words }, list = projects.live.map((p) => changeOf(p.id, since, today, records)), home = changeOf(null, since, today, records);
  const news = [...list.filter((c) => !quiet(c)).sort(byNews), ...(quiet(home) ? [] : [home])], still = list.filter(quiet), later = list.filter((c) => (c.days ?? 0) > 0), sooner = list.filter((c) => (c.days ?? 0) < 0), worst = [...later].sort((a, b) => b.days! - a.days!)[0];
  const sees = costs.length > 0, costed = list.filter((c) => c.cost), delta = costed.reduce((a, c) => a + c.cost!.delta, 0), base = costed.reduce((a, c) => a + c.cost!.was.eac!, 0), pair = costed[0]?.cost, everything = [...list, home];
  const inTry = (m: RiskMove, v: number | null) => (v ?? 0) * (m.risk.currency === 'TRY' ? 1 : fx.rate(m.risk.currency) || 0), sum = (...what: RiskMove['what'][]) => everything.reduce((a, c) => a + countRisks(c, ...what), 0), load = everything.reduce((a, c) => a + c.risks.reduce((b, m) => b + (m.what === 'happened' || m.what === 'closed' ? -inTry(m, m.was) : inTry(m, m.now) - inTry(m, m.was)), 0), 0);
  const taken = everything.reduce((a, c) => a + c.taken.length, 0), waiting = everything.reduce((a, c) => a + c.waiting.length, 0), name = (id: string) => (id ? projects.of(id)?.name ?? '—' : tx('The company'));
  const url = (o: Partial<SP>, path = '') => { const q = new URLSearchParams(Object.entries({ since: sp.since ? since : undefined, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/reports/changes${path}${q ? `?${q}` : ''}`; };
  const sel = everything.find((c) => (c.id || 'company') === sp.p) ?? null, moved = sel?.id ? await loadMoved(supabase, sel.id, since) : [], can = rights.has('rapor.words.change');
  const RiskPills = ({ c }: { c: Change }) => <>{(['happened', 'new', 'up', 'down', 'closed'] as const).map((w) => [w, countRisks(c, w)] as const).filter(([, n]) => n).map(([w, n]) => <Pill key={w} tone={RISK_TONE[w]}>{`${n} ${RISK_MOVE[w]}`}</Pill>)}</>;
  const BoardPills = ({ c }: { c: Change }) => <>{c.late.length > 0 && <Pill tone="danger">{tx('{n} late', { n: c.late.length })}</Pill>}{c.waiting.length > 0 && <Pill tone="gold">{tx('{n} waiting', { n: c.waiting.length })}</Pill>}{c.taken.length > 0 && <Pill tone="info">{tx('{n} decided', { n: c.taken.length })}</Pill>}</>;
  const End = ({ c }: { c: Change }) => c.days ? <Pill tone={c.days > 0 ? 'danger' : 'ok'}>{daysText(c.days)}</Pill> : <span className="text-[12px] text-muted">{c.finish?.is_now ? tx('did not move') : '—'}</span>;
  const Cost = ({ c }: { c: Change }) => c.cost ? <span className={`whitespace-nowrap ${!costNews(c) ? 'text-muted' : c.cost.delta > 0 ? 'text-danger' : 'text-ok'}`}>{signed(shortMoney(c.cost.delta), c.cost.delta)}{Math.abs(c.cost.pct) >= 0.05 && <span className="text-[12px]"> ({signed(pctText(fmtNum(c.cost.pct, 1)), c.cost.pct)})</span>}</span> : <span className="text-muted">—</span>;
  const Said = ({ c, cut }: { c: Change; cut?: boolean }) => c.word ? <span className={`text-[12px] text-muted ${cut ? 'line-clamp-2' : ''}`} title={c.word.body}>“{c.word.body}”{istDay(c.word.written_at) <= since && <> · {fmtDay(c.word.written_at)}</>}</span> : null;
  return (
    <div>
      <PageTitle title={tx('What changed?')} sub={tx('The end, the cost, the risks and the decisions of every project between two meetings')}>
        <form className="flex items-end gap-2 sm:items-center" data-nodraft>{sp.p && <input type="hidden" name="p" value={sp.p} />}<label className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]"><span className="w-full text-muted sm:w-auto">{tx('since')}</span><select name="since" defaultValue={since} className="input !w-52">{back.map((d) => <option key={d} value={d}>{fmtDay(d)}{d === addDays(today, -7) ? ` · ${tx('a week ago')}` : d === addDays(today, -14) ? ` · ${tx('two weeks ago')}` : ''}</option>)}</select></label><button className="btn-ghost">{tx('Show')}</button></form>
        <Link href={url({ since }, '/print')} className="btn-ghost"><Printer size={16} />{tx('For the meeting')}</Link>
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Finish dates moved')} value={later.length + sooner.length} icon={CalendarClock} tone={later.length ? 'danger' : 'ok'} sub={worst ? tx('the longest: {n} days, {p}', { n: worst.days!, p: name(worst.id) }) : sooner.length ? tx('all of them earlier') : tx('every project still ends on its day')} href={worst ? url({ p: worst.id }) : undefined} />
          <Stat label={tx('Expected cost')} value={pair ? <>{signed(shortMoney(delta), delta)} <span className="text-[13px] font-medium">TRY</span></> : '—'} icon={WalletCards} tone={!pair ? undefined : delta > 0 ? 'warn' : 'ok'} sub={pair ? `${monthLabel(pair.was.period)} → ${monthLabel(pair.is.period)}${base ? ` · ${signed(pctText(fmtNum((delta / base) * 100, 1)), delta)}` : ''}` : sees ? tx('no month-end record since then') : tx('amounts are not shown to you')} />
          <Stat label={tx('Risks')} value={sum('new', 'up', 'happened') ? `+${sum('new', 'up', 'happened')}` : sum('down', 'closed') ? `−${sum('down', 'closed')}` : 0} icon={ShieldAlert} tone={sum('happened') ? 'danger' : sum('new', 'up') ? 'warn' : 'ok'} sub={tx('expected loss {v} TRY', { v: signed(shortMoney(load), load) })} href="/app/reports/risks" />
          <Stat label={tx('Decisions taken')} value={taken} icon={Gavel} sub={waiting ? tx('{n} topics still wait for a board', { n: waiting }) : tx('no topic waits')} tone={waiting ? 'gold' : 'ok'} href="/app/reports/decisions" />
        </StatGrid>

        <Section title={tx('Since {d}', { d: fmtDay(since) })} n={news.length} sub={tx('The longest delay stands first. Press a project to see what is behind the figures.')} pad={false}>
          {!news.length ? <Empty title={tx('Nothing changed')} text={tx('No date, cost, risk or decision of any project has moved since then.')} /> : <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Project')}</th><th className="hidden md:table-cell">{tx('End of the work')}</th><th className="hidden text-end md:table-cell">{tx('Expected cost, TRY')}</th><th className="hidden lg:table-cell">{tx('Risks')}</th><th className="hidden lg:table-cell">{tx('Decisions')}</th></tr></thead>
            <tbody>{news.map((c) => <tr key={c.id || 'company'} className={sel?.id === c.id ? 'bg-gold/10' : ''}>
              <td className="max-w-[420px]"><Link href={url({ p: c.id || 'company' })} scroll={false} className="font-medium hover:text-gold">{name(c.id)}</Link>{c.word ? <span className="mt-0.5 block"><Said c={c} cut /></span> : c.id && <span className="block text-[12px] text-muted">{projects.of(c.id)?.job_no}</span>}
                <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[13px] lg:hidden"><span className="contents md:hidden">{!!c.days && <End c={c} />}{costNews(c) && <Cost c={c} />}</span><RiskPills c={c} /><BoardPills c={c} /></span></td>
              <td className="hidden whitespace-nowrap md:table-cell">{c.finish?.is_now ? <><span className="block tabular-nums">{fmtDay(c.finish.is_now)}</span><End c={c} /></> : '—'}</td>
              <td className="hidden text-end tabular-nums md:table-cell">{c.record?.eac ? <><span className="block">{shortMoney(c.record.eac)}</span><Cost c={c} /></> : '—'}</td>
              <td className="hidden lg:table-cell"><span className="flex flex-wrap gap-1.5">{c.risks.length ? <RiskPills c={c} /> : <span className="text-muted">—</span>}</span></td>
              <td className="hidden lg:table-cell"><span className="flex flex-wrap gap-1.5">{c.taken.length || c.waiting.length || c.late.length ? <BoardPills c={c} /> : <span className="text-muted">—</span>}</span></td></tr>)}</tbody></table></div>}
          {still.length > 0 && news.length > 0 && <p className="border-t border-border/60 px-4 py-3 text-[13px] text-muted">{tx('No change')}: {still.map((c, i) => <span key={c.id}>{i > 0 && ', '}<Link href={url({ p: c.id })} scroll={false} className="hover:text-ink hover:underline">{name(c.id)}</Link></span>)}</p>}
        </Section>
      </div>

      {sel && <SidePanel wide title={name(sel.id)} sub={tx('Since {d}', { d: fmtDay(since) })} close={url({})}>
        <div className="space-y-5">
          {sel.id && (can || sel.word) && <Section title={tx('In the words of the project')} sub={sel.word ? `${people.name(sel.word.written_by)} · ${fmtDay(sel.word.written_at)}` : tx('Nobody has written a word yet')}>
            {sel.word && !(can && mine(sel)) && <p className="text-[14px]">“{sel.word.body}”</p>}
            {can && <form key={`${sel.id}${sel.word?.id}`} action={saveWord} className={sel.word && !mine(sel) ? 'mt-3' : ''}><input type="hidden" name="project" value={sel.id} /><input type="hidden" name="back" value={url({ p: sel.id })} />
              <Field label={sel.word && !mine(sel) ? tx('A new word for this meeting') : tx('What should the meeting know?')}><textarea name="body" required minLength={3} maxLength={600} rows={2} defaultValue={mine(sel) ? sel.word!.body : ''} className="input" placeholder={tx('Why the date or the cost moved, and what is needed')} /></Field>
              <div className="mt-2 text-end"><button className="btn-gold">{tx('Save')}</button></div></form>}
          </Section>}

          {sel.finish && <Section title={tx('End of the work')} sub={sel.finish.planned ? tx('the first plan said {d}', { d: fmtDay(sel.finish.planned) }) : undefined}>
            <p className="flex flex-wrap items-center gap-2 text-[14px] tabular-nums">{sel.finish.was && sel.days ? <><span className="text-muted">{fmtDay(sel.finish.was)}</span><ArrowRight size={14} className="text-muted" /></> : null}<b>{fmtDay(sel.finish.is_now)}</b><End c={sel} />{sel.finish.planned && sel.finish.is_now && sel.finish.is_now > sel.finish.planned && <span className="text-[13px] text-muted">{tx('{n} days behind the first plan', { n: dayDiff(sel.finish.planned, sel.finish.is_now) })}</span>}</p>
            {moved.length > 0 && <><p className="mt-3 text-[12px] font-semibold text-muted">{tx('{n} works moved', { n: moved.length })}</p>
              <ul className="mt-1 divide-y divide-border/60 text-[13px]">{moved.slice(0, 12).map((m) => <li key={m.code} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0"><span className="block truncate" title={m.name ?? ''}>{m.name ?? m.code}</span><span className="block text-[12px] text-muted">{[m.code, m.moved_at && fmtDay(m.moved_at), m.moved_by && people.name(m.moved_by)].filter(Boolean).join(' · ')}</span></span>
                <span className="shrink-0 text-end tabular-nums"><span className="block">{m.is_now ? fmtDay(m.is_now) : tx('taken out')}</span>{m.is_now && <span className={`block text-[12px] ${m.is_now > m.was ? 'text-danger' : 'text-ok'}`}>{daysText(dayDiff(m.was, m.is_now))}</span>}</span></li>)}</ul>
              {moved.length > 12 && <p className="mt-2 text-[12px] text-muted">{tx('{n} other works', { n: moved.length - 12 })}</p>}</>}
          </Section>}

          {sel.record && <Section title={tx('Expected cost, TRY')} sub={sel.cost ? `${monthLabel(sel.cost.was.period)} → ${monthLabel(sel.cost.is.period)}` : tx('There is no newer month-end record to compare with')}>
            <p className="flex flex-wrap items-center gap-2 text-[14px] tabular-nums">{sel.cost && <><span className="text-muted">{fmtNum(sel.cost.was.eac, 0)}</span><ArrowRight size={14} className="text-muted" /></>}<b>{fmtNum(sel.record.eac, 0)}</b><Cost c={sel} /></p>
            {sel.record.revised_budget !== null && <p className="mt-1 text-[13px] text-muted">{sel.record.eac! > sel.record.revised_budget ? tx('{v} TRY above the budget', { v: fmtNum(sel.record.eac! - sel.record.revised_budget, 0) }) : tx('{v} TRY below the budget', { v: fmtNum(sel.record.revised_budget - sel.record.eac!, 0) })}{sel.cost && sel.cost.was.revised_budget !== sel.record.revised_budget && <> · {tx('the budget changed by {v} TRY', { v: signed(fmtNum((sel.record.revised_budget ?? 0) - (sel.cost.was.revised_budget ?? 0), 0), (sel.record.revised_budget ?? 0) - (sel.cost.was.revised_budget ?? 0)) })}</>}</p>}
            {sel.cost && <CodeTable c={sel} />}
            {sel.clients.length > 0 && <><p className="mt-3 text-[12px] font-semibold text-muted">{tx('Changes the client approved')}</p><ul className="mt-1 divide-y divide-border/60 text-[13px]">{sel.clients.map((k) => <li key={k.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0"><span className="block">{k.title}</span><span className="block text-[12px] text-muted">{[k.number, fmtDay(k.approved_at)].filter(Boolean).join(' · ')}</span></span><span className="shrink-0 text-end tabular-nums"><span className="block whitespace-nowrap">{signed(fmtNum(k.amount, 0), k.amount)} {k.currency}</span>{k.days > 0 && <span className="block text-[12px] text-muted">{tx('{n} more days', { n: k.days })}</span>}</span></li>)}</ul></>}
          </Section>}

          {sel.risks.length > 0 && <Section title={tx('Risks')} n={sel.risks.length}><ul className="divide-y divide-border/60 text-[13px]">{sel.risks.map((m) => { const Icon = m.what === 'down' || m.what === 'closed' ? ArrowDownRight : ArrowUpRight; return <li key={m.risk.id} className="flex items-start justify-between gap-3 py-2"><span className="flex min-w-0 gap-2"><Icon size={15} className={`mt-0.5 shrink-0 ${m.what === 'down' || m.what === 'closed' ? 'text-ok' : 'text-danger'}`} /><span className="min-w-0"><Link href={`/app/reports/risks?id=${m.risk.id}`} className="font-medium hover:text-gold">{m.risk.title}</Link><span className="mt-0.5 block"><Pill tone={RISK_TONE[m.what]}>{RISK_MOVE[m.what]}</Pill></span></span></span>
            <span className="shrink-0 whitespace-nowrap text-end tabular-nums">{m.now === null ? '—' : `${fmtNum(m.now, 0)} ${m.risk.currency}`}{m.was !== null && m.was !== m.now && <span className="block text-[12px] text-muted">{tx('was {v}', { v: fmtNum(m.was, 0) })}</span>}</span></li>; })}</ul></Section>}

          {sel.taken.length + sel.waiting.length + sel.late.length > 0 && <Section title={tx('Decisions')}><Timeline items={[...sel.waiting.map((d) => ({ d, when: d.needed_on ? tx('needed by {d}', { d: fmtDay(d.needed_on) }) : tx('no day'), tone: (d.needed_on && d.needed_on < today ? 'danger' : 'gold') as Tone, t: tx('waits for a board') })), ...sel.late.map((d) => ({ d, when: fmtDay(d.due_on), tone: 'danger' as Tone, t: tx('should have been done by now') })), ...sel.taken.filter((d) => !sel.late.includes(d)).map((d) => ({ d, when: fmtDay(d.decided_on), tone: (d.status === 'rejected' ? 'muted' : 'ok') as Tone, t: d.status === 'rejected' ? tx('not approved') : tx('decided') }))]
            .map((x) => ({ when: x.when, tone: x.tone, text: <Link href={`/app/reports/decisions?id=${x.d.id}`} className="hover:text-gold">{x.d.title} <span className="text-[12px] text-muted">· {x.t}</span></Link> }))} /></Section>}
          {quiet(sel) && !sel.waiting.length && !sel.late.length && <p className="text-[13px] text-muted">{tx('Nothing has moved in this project since then.')}</p>}
          {sel.id && <p className="flex flex-wrap gap-2"><Link href={`/app/projects/${sel.id}`} className="btn-ghost">{tx('Open the project')}</Link></p>}
        </div></SidePanel>}
    </div>
  );

  /** The word of today is corrected, an older one stays as it was said. */
  function mine(c: Change) { return !!c.word && c.word.written_by === user.id && istDay(c.word.written_at) === today; }
  function CodeTable({ c }: { c: Change }) {
    const rows = costMoves(c.cost!.was, c.cost!.is), top = rows.slice(0, 8), rest = rows.slice(8).reduce((a, r) => a + r.delta, 0);
    return !rows.length ? null : <div className="mt-3 overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Cost code')}</th><th className="text-end">{monthLabel(c.cost!.is.period)}</th><th className="text-end">{tx('Change')}</th></tr></thead><tbody>
      {top.map((r) => <tr key={r.code}><td><span className="block">{names?.(c.id, r.code)}</span><span className="block text-[12px] text-muted">{r.code}</span></td><td className="whitespace-nowrap text-end tabular-nums">{fmtNum(r.is, 0)}</td><td className={`whitespace-nowrap text-end tabular-nums ${r.delta > 0 ? 'text-danger' : 'text-ok'}`}>{signed(fmtNum(r.delta, 0), r.delta)}</td></tr>)}
      {rows.length > 8 && <tr><td className="text-muted">{tx('{n} other codes', { n: rows.length - 8 })}</td><td /><td className="whitespace-nowrap text-end tabular-nums text-muted">{signed(fmtNum(rest, 0), rest)}</td></tr>}</tbody></table></div>;
  }
}
