import Link from 'next/link';
import { ArrowRight, Coins, Hourglass, Inbox, OctagonPause } from 'lucide-react';
import { Empty, Field, Pill, Props, Section, Select, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum } from '@/lib/format';
import { addDays, dayDiff } from '@/lib/claims';
import { answerTimes, isWaiting, type Question } from '@/lib/design';
import { loadProjects, loadQuestions } from '@/lib/design-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { Left, ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { saveQuestion } from '../actions';

type SP = { p?: string; t?: string; id?: string };

/** Letters that ask for an answer: who holds each one, since when, which work stops, and whether the price changes. */
export default async function Questions(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), [projects, rights] = await Promise.all([loadProjects(supabase), loadRights(supabase, 'design')]), cur = projects.of(sp.p), all = await loadQuestions(supabase, cur?.id);
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: sp.p, t: sp.t, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/design/questions${x.size ? `?${x}` : ''}`; };
  const wait = all.filter(isWaiting), them = wait.filter((q) => !q.to_us), us = wait.filter((q) => q.to_us), stops = wait.filter((q) => q.stops_work), price = all.filter((q) => q.price_effect), late = (xs: Question[]) => xs.filter((q) => q.due_date && q.due_date < today).length;
  const old = (xs: Question[]) => (xs.length ? Math.max(...xs.map((q) => dayDiff(q.sent_on, today))) : 0);
  const TABS = [{ k: 'them', l: tx('With others'), xs: them }, { k: 'us', l: tx('With us'), xs: us, tone: 'warn' as const }, { k: 'stops', l: tx('Stops a work'), xs: stops, tone: 'danger' as const }, { k: 'price', l: tx('Changes the price'), xs: price }, { k: 'done', l: tx('Answered'), xs: all.filter((q) => !isWaiting(q)) }];
  const tab = TABS.find((t) => t.k === sp.t) ?? (stops.length ? TABS[2] : TABS[0]), list = [...tab.xs].sort((a, b) => (tab.k === 'done' ? b.sent_on.localeCompare(a.sent_on) : a.sent_on.localeCompare(b.sent_on))), shown = list.slice(0, 100), sel = all.find((q) => q.id === sp.id);
  const times = answerTimes(all, addDays(today, -365), today), can = rights.has('design.questions.change');
  const { data: acts } = sel && can ? await supabase.from('pl_activities').select('id, code, name, start_date, pl_schedules!inner(project_id)').eq('pl_schedules.project_id', sel.project_id).lt('progress', 100).order('start_date').limit(300) : { data: null };
  return (
    <div>
      <PageTitle title={tx('Open questions')} sub={tx('Who holds each question, since when, and what it does to the work')}>
        <ProjectPick list={projects.list} cur={cur?.id} keep={{ t: sp.t }} />
        <Link href="/app/dcc/mail/new" className="btn-gold">{tx('Ask a question')}</Link>
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('With others')} value={them.length} icon={Hourglass} tone={late(them) ? 'danger' : undefined} sub={them.length ? tx('{n} past the day, the oldest {d} days', { n: late(them), d: old(them) }) : tx('Nothing is waited for')} href={url({ t: 'them', id: undefined })} />
          <Stat label={tx('With us')} value={us.length} icon={Inbox} tone={late(us) ? 'danger' : us.length ? 'warn' : undefined} sub={us.length ? tx('{n} past the day, the oldest {d} days', { n: late(us), d: old(us) }) : tx('Nobody waits for us')} href={url({ t: 'us', id: undefined })} />
          <Stat label={tx('Stops a work')} value={stops.length} icon={OctagonPause} tone={stops.length ? 'danger' : undefined} sub={stops.length ? tx('waiting {n} days in total', { n: stops.reduce((a, q) => a + dayDiff(q.sent_on, today), 0) }) : tx('No work stands still')} href={url({ t: 'stops', id: undefined })} />
          <Stat label={tx('Changes the price')} value={price.length} icon={Coins} sub={tx('to be carried into a claim')} href={url({ t: 'price', id: undefined })} />
        </StatGrid>
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section className="card overflow-hidden">
            <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.xs.length ? t.tone : undefined }))} cur={tab.k} href={(k) => url({ t: k })} />
            {shown.length ? <ul className="divide-y divide-border/60">{shown.map((q) => { const w = isWaiting(q); return (
              <li key={q.id}><Link href={url({ t: tab.k, id: q.id })} scroll={false} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-gold/5">
                <span className="min-w-0 flex-1 basis-64"><span className="block text-[14px] font-medium">{q.subject}</span><span className="block text-[12px] text-muted"><span className="code">{q.number}</span> · {fmtDay(q.sent_on)}</span>
                  {q.activity_name && <span className="block text-[12px] text-muted">{tx('Waiting work')}: {q.activity_name}</span>}</span>
                <span className="flex items-center gap-1.5 text-[12px] text-muted">{q.from_code}<ArrowRight size={13} className="flip-rtl" /><b className="font-semibold text-ink">{q.to_codes}</b></span>
                <span className="flex flex-wrap items-center gap-1.5">{q.stops_work && w && <Pill tone="danger">{tx('Stops a work')}</Pill>}{q.price_effect && <Pill tone="gold">{tx('Price')}</Pill>}
                  {w ? <Left days={q.due_date ? dayDiff(today, q.due_date) : null} /> : <Pill tone="ok">{q.answered_on ? tx('answered in {n} days', { n: Math.max(0, dayDiff(q.sent_on, q.answered_on)) }) : tx('Closed')}</Pill>}</span>
              </Link></li>); })}</ul> : <Empty title={tx('No question here')} text={tx('Letters that ask for an answer appear here by themselves; nothing is entered twice.')} />}
            {list.length > shown.length && <p className="border-t border-border px-4 py-3 text-center text-[12px] text-muted">{tx('The first {a} of {b} are shown.', { a: shown.length, b: list.length })}</p>}
          </section>
          <Section title={tx('Who answers how fast')} sub={tx('Average of the last 12 months')} pad={false}>
            {times.length ? <ul className="divide-y divide-border/60">{times.map((r) => (
              <li key={r.name} className="px-4 py-3 text-[13px]"><span className="flex items-baseline justify-between gap-3"><span className="min-w-0 font-medium">{r.name}</span><span className="shrink-0 tabular-nums">{r.avg === null ? '—' : tx('{n} days', { n: fmtNum(r.avg, 1) })}</span></span>
                <span className="block text-[12px] text-muted">{r.open ? <>{tx('{n} open', { n: r.open })}{r.late > 0 && <span className="text-danger"> · {tx('{n} late', { n: r.late })}</span>} · {tx('the oldest {n} days', { n: r.oldest })}</> : tx('nothing open')}</span></li>))}</ul> : <Empty compact title={tx('No answer yet')} />}
          </Section>
        </div>
      </div>
      {sel && (
        <SidePanel title={sel.subject} sub={<span className="code">{sel.number}</span>} close={url({ t: tab.k })}>
          <div className="space-y-5">
            <Props rows={[[tx('Project'), projects.of(sel.project_id)?.name], [tx('Asked by'), sel.from_name], [tx('Held by'), isWaiting(sel) ? sel.to_names : '—'], [tx('Sent on'), fmtDay(sel.sent_on)], [tx('Answer due'), sel.due_date ? <span key="d" className="flex flex-wrap items-center gap-2">{fmtDay(sel.due_date)}{isWaiting(sel) && <Left days={dayDiff(today, sel.due_date)} />}</span> : '—'], [tx('Answered'), sel.answered_on ? fmtDay(sel.answered_on) : isWaiting(sel) ? tx('Not yet') : tx('Closed')]]} />
            {can ? <form action={saveQuestion} className="grid grid-cols-1 gap-3">
              <input type="hidden" name="mail_id" value={sel.id} /><input type="hidden" name="back" value={url({ t: tab.k, id: sel.id })} />
              <Field label={tx('Which work waits for the answer')}><Select name="activity_id" defaultValue={sel.activity_id ?? ''} className="input"><option value="">—</option>{sel.activity_id && !(acts ?? []).some((a) => a.id === sel.activity_id) && <option value={sel.activity_id}>{sel.activity_name}</option>}{(acts ?? []).map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}{a.start_date ? ` · ${fmtDay(a.start_date)}` : ''}</option>)}</Select></Field>
              <label className="flex min-h-[40px] items-center gap-2 text-[14px]"><input type="checkbox" name="stops_work" defaultChecked={sel.stops_work} />{tx('The work stands still until the answer comes')}</label>
              <label className="flex min-h-[40px] items-center gap-2 text-[14px]"><input type="checkbox" name="price_effect" defaultChecked={sel.price_effect} />{tx('The answer changes the price or the time')}</label>
              <Field label={tx('Note')}><textarea name="note" rows={3} maxLength={500} defaultValue={sel.note ?? ''} className="input" /></Field>
              <button className="btn-gold">{tx('Save')}</button>
            </form> : <Props rows={[[tx('Waiting work'), sel.activity_name ?? '—'], [tx('Stops a work'), sel.stops_work ? tx('Yes') : tx('No')], [tx('Changes the price'), sel.price_effect ? tx('Yes') : tx('No')], [tx('Note'), sel.note ?? '—']]} />}
            <p className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-3 text-[13px]"><Link href={`/app/dcc/mail/${sel.id}`} className="text-gold hover:underline">{sel.to_us && isWaiting(sel) ? tx('Open the letter and answer') : tx('Open the letter')}</Link>{(sel.price_effect || sel.stops_work) && <Link href={`/app/contracts/claims?new=1&p=${sel.project_id}&title=${encodeURIComponent(sel.subject.slice(0, 120))}`} className="text-gold hover:underline">{tx('Open a claim from it')}</Link>}</p>
          </div>
        </SidePanel>)}
    </div>
  );
}
