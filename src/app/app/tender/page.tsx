import Link from 'next/link';
import { CalendarClock, Hourglass, ListChecks, Trophy } from 'lucide-react';
import { Empty, More, Pill, Section, SidePanel, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { rateFn } from '@/lib/cost';
import { fmtDay } from '@/lib/format';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { isOpen, marksOf, nextStep, scoreOf, STAGE_NAME, type Stage, type Tender } from '@/lib/tender';
import { loadTenders, tenderRights } from '@/lib/tender-server';
import { todayIst } from '@/lib/day';
import { tx, uiLocale } from '@/lib/tx';
import { Left } from '../contracts/parts';
import { PageTitle } from '../supply-chain/PageTitle';
import { MARK_ICON, MarkLine, Ready, short, TenderForm } from './parts';

const SPAN = 90, OPEN: Stage[] = ['lead', 'preparing', 'submitted'];

/** Tenders in hand: the dates of the next 90 days, how ready each file is, and what the offers are worth. */
export default async function Tenders(props: { searchParams: Promise<{ new?: string; q?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst();
  const [all, people, can, rate] = await Promise.all([loadTenders(supabase), loadPeople(supabase), tenderRights(supabase), rateFn(supabase)]);
  if (!can.sees) return <div><PageTitle title={tx('Tenders')} /><div className="p-4 sm:p-6"><div className="card"><Empty title={tx('This page requires price permission')} text={tx('Because it contains bid amounts, it is closed to those without the “See prices and amounts” permission.')} /></div></div></div>;
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR'), hit = (t: Tender) => !q || `${t.title} ${t.client}`.toLocaleLowerCase('tr-TR').includes(q);
  const open = all.filter((t) => isOpen(t.stage)), list = open.filter(hit), found = q ? all.filter((t) => !isOpen(t.stage) && hit(t)) : [];
  const byBid = (a: Tender, b: Tender) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999');
  const getting = open.filter((t) => t.stage !== 'submitted' && t.due_date && t.due_date >= today).sort(byBid), next = getting[0];
  const prep = open.filter((t) => t.stage === 'preparing'), left = prep.reduce((a, t) => a + t.tasks - t.tasks_done, 0), late = prep.reduce((a, t) => a + t.tasks_late, 0);
  const inTry = (t: Tender) => Number(t.amount ?? 0) * rate(t.currency), waiting = open.filter((t) => t.stage === 'submitted'), over = waiting.filter((t) => t.valid_until && t.valid_until < today);
  const from = addDays(today, -1095), decided = all.filter((t) => (t.stage === 'won' || t.stage === 'lost') && (t.result_on ?? t.due_date ?? '') >= from), won = decided.filter((t) => t.stage === 'won').length;
  const handover = all.filter((t) => t.stage === 'won' && !t.handed_over_on);
  const months: { at: number; label: string }[] = [];
  for (let i = 1; i <= SPAN; i++) { const d = addDays(today, i); if (d.endsWith('-01')) months.push({ at: (i / SPAN) * 100, label: new Date(`${d}T12:00:00Z`).toLocaleDateString(uiLocale(), { month: 'long' }) }); }
  const rows = list.map((t) => ({ t, marks: marksOf(t).map((m) => ({ ...m, left: dayDiff(today, m.on) })).filter((m) => m.left >= 0) })).filter((r) => r.marks.some((m) => m.left <= SPAN)).sort((a, b) => Math.min(...a.marks.map((m) => m.left)) - Math.min(...b.marks.map((m) => m.left)));
  return (
    <div>
      <PageTitle title={tx('Tenders')} sub={tx('What is coming, how ready we are and what it is worth')}>
        <form className="flex gap-2" data-nodraft><input name="q" defaultValue={searchParams.q} placeholder={tx('Search job name or client')} aria-label={tx('Search job name or client')} className="input !w-56" /></form>
        {can.change && <Link href="/app/tender?new=1" scroll={false} className="btn-gold">{tx('New tender')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Next bid day')} value={next ? tx('{n} days', { n: dayDiff(today, next.due_date!) }) : '—'} icon={CalendarClock} tone={next && dayDiff(today, next.due_date!) <= 7 ? 'danger' : undefined} sub={next ? `${fmtDay(next.due_date)} · ${next.title}` : tx('No bid day entered')} href={next ? `/app/tender/${next.id}` : undefined} />
          <Stat label={tx('Being prepared')} value={prep.length} icon={ListChecks} tone={late ? 'warn' : undefined} sub={late ? tx('{n} things to prepare, {l} of them late', { n: left, l: late }) : tx('{n} things to prepare', { n: left })} />
          <Stat label={tx('Waiting for the result')} value={waiting.length} icon={Hourglass} tone={over.length ? 'danger' : undefined} sub={over.length ? tx('{n} of our offers have run out', { n: over.length }) : waiting.length ? tx('about {v}', { v: short(waiting.reduce((a, t) => a + inTry(t), 0), 'TRY') }) : tx('No offer is out')} />
          <Stat label={tx('Won in three years')} value={decided.length ? tx('{n}%', { n: Math.round((won / decided.length) * 100) }) : '—'} icon={Trophy} sub={tx('{a} of {b} bids', { a: won, b: decided.length })} href="/app/tender/results" />
        </StatGrid>

        {!!handover.length && can.handover && (
          <Section title={tx('Won, not handed over yet')} sub={tx('The site starts without the price and the promises behind it')} pad={false}>
            <ul className="divide-y divide-border/60">{handover.map((t) => <li key={t.id}><Link href={`/app/tender/${t.id}`} className="flex min-h-[44px] items-center gap-3 px-4 py-2 text-[13px] hover:bg-gold/5"><span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3"><span className="block min-w-0 flex-1 font-medium">{t.title}</span><span className="block text-muted">{t.client}</span></span><span className="shrink-0 text-gold">{tx('Hand over')}</span></Link></li>)}</ul>
          </Section>)}

        <Section title={tx('Next 90 days')} sub={tx('The large mark is the bid day. Orange and red: within a week.')}>
          {rows.length ? <div>
            <div className="grid grid-cols-1 items-end gap-x-3 text-[11px] text-muted sm:grid-cols-[230px_minmax(0,1fr)]"><span className="hidden sm:block" /><span className="relative block h-4">{months.map((m) => <span key={m.at} className="absolute -translate-x-1/2 capitalize" style={{ left: `${m.at}%` }}>{m.label}</span>)}</span></div>
            {rows.map(({ t, marks }) => (
              <div key={t.id} className="grid grid-cols-1 items-center gap-x-3 gap-y-1 border-t border-border/60 py-1.5 sm:grid-cols-[230px_minmax(0,1fr)]">
                <Link href={`/app/tender/${t.id}`} className="min-w-0 text-[13px] hover:text-gold"><span className="block truncate font-medium">{t.title}</span><span className="block truncate text-[11px] text-muted">{STAGE_NAME[t.stage]} · {t.client}</span></Link>
                <MarkLine marks={marks} today={today} span={SPAN} at={`/app/tender/${t.id}`} lines={months.map((m) => m.at)} />
              </div>))}
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">{marksOf({ visit_on: today, questions_by: today, due_date: today, opens_on: today, valid_until: today, stage: 'lead' }).map((m) => { const Icon = MARK_ICON[m.k]; return <span key={m.k} className="flex items-center gap-1"><Icon size={12} />{m.label}</span>; })}</p>
          </div> : <Empty compact title={tx('No dates in the next 90 days')} text={tx('Enter the bid day, the site visit and the last day for questions; they appear here by themselves.')} />}
        </Section>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {OPEN.map((k) => { const xs = list.filter((t) => t.stage === k).sort(byBid), sum = xs.reduce((a, t) => a + inTry(t), 0); return (
            <section key={k} className="rounded-xl border border-border bg-surface-2/40 p-2">
              <p className="flex items-baseline justify-between px-1.5 pb-2 pt-1 text-[13px] font-semibold">{STAGE_NAME[k]}<span className="text-[11px] font-normal text-muted">{xs.length ? tx('about {v}', { v: short(sum, 'TRY') }) : ''}</span></p>
              <div className="grid grid-cols-1 gap-2">
                {xs.map((t) => { const due = t.stage === 'submitted' ? t.valid_until : t.due_date, s = scoreOf(t.scores); return (
                  <Link key={t.id} href={`/app/tender/${t.id}`} className="card block p-3 transition hover:border-gold">
                    <span className="flex items-start justify-between gap-2"><span className="min-w-0"><span className="line-clamp-2 text-[14px] font-medium leading-snug">{t.title}</span><span className="block truncate text-[12px] text-muted">{t.client}</span></span>{due && <span className="shrink-0"><Left days={dayDiff(today, due)} /></span>}</span>
                    <span className="mt-2 flex items-center justify-between gap-2 text-[12px]"><span className="font-semibold tabular-nums">{short(t.amount, t.currency)}</span><span className="text-muted">{t.stage === 'lead' ? (s.value === null ? tx('Not scored yet') : tx('Score {n}', { n: s.value })) : t.stage === 'submitted' ? tx('chance {n}%', { n: t.probability }) : people.name(t.lead_id)}</span></span>
                    {t.stage === 'preparing' && <span className="mt-2 block"><Ready t={t} /></span>}
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      {t.stage !== 'submitted' && t.tasks_late > 0 && <Pill tone="danger">{tx('{n} late', { n: t.tasks_late })}</Pill>}
                      {t.stage !== 'submitted' && t.papers_lapsing > 0 && <Pill tone="warn">{tx('{n} papers lapse before the bid', { n: t.papers_lapsing })}</Pill>}
                      {t.stage === 'preparing' && t.unpriced > 0 && <Pill tone="muted">{tx('{n} lines without a price', { n: t.unpriced })}</Pill>}
                      {t.stage === 'lead' && <Pill tone="muted">{nextStep(t, today)}</Pill>}
                    </span>
                  </Link>); })}
                {!xs.length && <p className="px-1.5 pb-2 text-[12px] text-muted">{tx('Nothing here')}</p>}
              </div>
            </section>); })}
        </div>
        {!!found.length && <Section title={tx('Closed tenders found')} n={found.length} pad={false}><ul className="divide-y divide-border/60">{found.slice(0, 20).map((t) => <li key={t.id}><Link href={`/app/tender/${t.id}`} className="flex min-h-[44px] items-center gap-3 px-4 py-2 text-[13px] hover:bg-gold/5"><span className="min-w-0 flex-1">{t.title}</span><span className="text-muted">{STAGE_NAME[t.stage]}</span></Link></li>)}</ul></Section>}
        {!q && <p className="text-end"><More href="/app/tender/results">{tx('Closed tenders and what they teach')}</More></p>}
      </div>
      {searchParams.new && can.change && <SidePanel title={tx('New tender')} sub={tx('Name, client and bid day are enough to start.')} close="/app/tender"><TenderForm t={{}} people={people.list} /></SidePanel>}
    </div>
  );
}
