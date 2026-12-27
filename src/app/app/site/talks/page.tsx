import Link from 'next/link';
import { CalendarCheck, EarOff, Megaphone, Users } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import Files from '@/components/Files';
import { Empty, Pill, Props, Section, SidePanel, Stat, StatGrid } from '@/components/ui';
import { displayName, requireActive } from '@/lib/session';
import { addDays, dayDiff } from '@/lib/claims';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { heard, silent, topicPoints, topicTitle } from '@/lib/site-day';
import { loadAdvice, loadCrews, loadTalks, loadTopics } from '@/lib/site-day-server';
import { todayIst } from '@/lib/day';
import { tx, uiLang } from '@/lib/tx';
import { ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { deleteTalk } from './actions';
import { Weeks, why } from './parts';
import TalkForm from './TalkForm';

type SP = { p?: string; id?: string; new?: string; t?: string; c?: string };

/** Ten minutes before work: what to talk about today on each site, and which crews have not heard anything lately. */
export default async function Talks(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, profile } = await requireActive(), today = todayIst(), lang = uiLang();
  const [talks, topics, advice, crews, projects, rights] = await Promise.all([loadTalks(supabase, addDays(today, -89), sp.p), loadTopics(supabase), loadAdvice(supabase, sp.p), loadCrews(supabase), loadProjects(supabase), loadRights(supabase, 'hse')]);
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: sp.p, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/site/talks${x.size ? `?${x}` : ''}`; };
  const topic = new Map(topics.map((t) => [t.id, t])), here = crews.filter((c) => !sp.p || c.project_id === sp.p), week = talks.filter((t) => dayDiff(t.held_on, today) < 7), quiet = silent(here, talks, today), can = rights.has('hse.talks.create');
  const sites = [...new Set(here.map((c) => c.project_id))].map((id) => ({ id, p: projects.of(id), crews: here.filter((c) => c.project_id === id), quiet: quiet.filter((c) => c.project_id === id).length, best: (advice.get(id) ?? []).slice(0, sp.p ? 4 : 1) })).sort((a, b) => b.quiet - a.quiet || (a.p?.job_no ?? '').localeCompare(b.p?.job_no ?? ''));
  const name = (t: { topic_id: string | null; title: string }) => { const x = t.topic_id && topic.get(t.topic_id); return x ? topicTitle(x, lang) : t.title; }, latest = [...talks].sort((a, b) => b.held_on.localeCompare(a.held_on) || a.title.localeCompare(b.title));
  let sel = talks.find((t) => t.id === sp.id) ?? null;
  if (sp.id && !sel) sel = (await supabase.from('hse_talks').select('*').eq('id', sp.id).maybeSingle()).data;
  const start = sp.new ? { project_id: sp.p, topic_id: sp.t ?? null, crew: sp.c ?? null } : null, lists = latest.filter((t) => t.names).map((t) => ({ project_id: t.project_id, crew: t.crew, names: t.names! })), choice = topics.filter((t) => t.is_active || t.id === sel?.topic_id).map((t) => ({ id: t.id, title: topicTitle(t, lang), points: topicPoints(t, lang) }));
  const Tell = ({ p, t }: { p: string; t: string }) => <span className="flex flex-wrap gap-2 whitespace-nowrap lg:justify-end"><Link href={`/app/site/talks/print?p=${p}&t=${t}`} className="btn-ghost">{tx('Print the list')}</Link>{can && <Link href={url({ p, t, new: '1' })} scroll={false} className="btn-ghost">{tx('Done, record it')}</Link>}</span>;
  const last = (
    <Section title={tx('Last talks')} n={latest.length} pad={false}>
      {latest.length ? <ul className="divide-y divide-border/60">{latest.slice(0, 30).map((t) => <li key={t.id}><Link href={url({ id: t.id })} scroll={false} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2.5 text-[13px] hover:bg-surface-2/50 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_110px_100px] ${sel?.id === t.id ? 'bg-gold/10' : ''}`}><span className="min-w-0"><span className="block truncate font-medium">{name(t)}</span><span className="block truncate text-[12px] text-muted lg:hidden">{projects.of(t.project_id)?.name}</span></span><span className="hidden min-w-0 truncate text-[12px] text-muted lg:block">{[!sp.p && projects.of(t.project_id)?.name, t.crew ?? tx('Everybody on site')].filter(Boolean).join(' · ')}</span><span className="hidden text-end tabular-nums lg:block">{tx('{n} people', { n: t.people })}</span><span className="text-end text-[12px] text-muted">{fmtDay(t.held_on)}</span></Link></li>)}</ul>
        : <Empty compact title={tx('No talk is recorded yet')} />}
    </Section>);
  return (
    <div>
      <PageTitle title={tx('Toolbox talks')} sub={tx('Ten minutes before work: one topic, one crew, one list')}><ProjectPick list={projects.live} cur={sp.p} />
        {rights.has('hse.topics.change') && <Link href="/app/site/talks/topics" className="btn-ghost">{tx('Topics')}</Link>}{can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Record a talk')}</Link>}</PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Crews that heard nothing for a week')} value={quiet.length} icon={EarOff} tone={quiet.length ? 'warn' : 'ok'} bar={here.length ? { v: here.length - quiet.length, max: here.length, tone: 'ok' } : undefined} sub={tx('of {n} crews on site', { n: here.length })} />
          <Stat label={tx('Talks this week')} value={week.length} icon={Megaphone} sub={tx('{n} in the last 90 days', { n: talks.length })} />
          <Stat label={tx('People reached this week')} value={fmtNum(week.reduce((a, t) => a + t.people, 0), 0)} icon={Users} sub={tx('counted at every talk')} />
          {sp.p ? <Stat label={tx('Last talk')} value={latest[0] ? fmtDay(latest[0].held_on) : '—'} icon={CalendarCheck} sub={latest[0] ? name(latest[0]) : tx('No talk is recorded yet')} />
            : <Stat label={tx('Sites with a talk this week')} value={`${sites.filter((s) => week.some((t) => t.project_id === s.id)).length}/${sites.length}`} icon={CalendarCheck} sub={tx('sites with people on them')} />}
        </StatGrid>

        {sp.p ? sites.map((s) => <div key={s.id} className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          <div className="space-y-4"><Section title={tx('What to talk about today')} sub={tx('From open work permits, recent incidents and the weather')} pad={false}>
            <ul className="divide-y divide-border/60">{s.best.map((a) => { const t = topic.get(a.topic_id)!; return <li key={a.topic_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 text-[13px]"><span className="min-w-0"><span className="block font-medium">{topicTitle(t, lang)}</span><span className="block text-[12px] text-muted">{why(a, today)}</span></span><Tell p={s.id} t={a.topic_id} /></li>; })}</ul></Section>{last}</div>
          <Section title={tx('Crews')} sub={tx('One square per week, the last one is this week')} pad={false}>
            <ul className="divide-y divide-border/60">{s.crews.map((c) => { const w = heard(c, talks, today); return <li key={c.crew} className="grid grid-cols-[minmax(0,1fr)_84px] items-center gap-y-2 sm:grid-cols-[minmax(0,1fr)_84px_136px] gap-3 px-4 py-2 text-[13px]"><span className="min-w-0 truncate"><span className="font-medium">{c.crew}</span><span className="ms-2 text-[12px] text-muted">{tx('{n} people', { n: c.people })}</span></span><Weeks list={w} /><span className="col-span-2 whitespace-nowrap sm:col-span-1 sm:text-end">{can && <Link href={url({ new: '1', c: c.crew, t: s.best[0]?.topic_id })} scroll={false} className="btn-ghost">{tx('Done, record it')}</Link>}</span></li>; })}</ul></Section></div>)
          : <Section title={tx('Sites today')} sub={tx('One topic for each site, from its open work permits, recent incidents and the weather')} pad={false}>
            {sites.length ? <ul className="divide-y divide-border/60">{sites.map((s) => { const a = s.best[0], t = a && topic.get(a.topic_id); return <li key={s.id} className="grid grid-cols-1 items-center gap-x-4 gap-y-2 px-4 py-2.5 text-[13px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_150px] xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_150px_270px]">
              <Link href={url({ p: s.id })} className="min-w-0 hover:text-gold"><span className="block truncate font-medium">{s.p?.name}</span><span className="block text-[12px] text-muted">{s.p?.job_no} · {tx('{n} crews', { n: s.crews.length })}</span></Link>
              <span className="min-w-0">{t && <><span className="block truncate font-medium">{topicTitle(t, lang)}</span><span className="block truncate text-[12px] text-muted">{why(a, today)}</span></>}</span>
              <span>{s.quiet ? <Pill tone={s.quiet === s.crews.length ? 'danger' : 'warn'}>{tx('{n} crews without a talk', { n: s.quiet })}</Pill> : <Pill tone="ok">{tx('all crews reached')}</Pill>}</span>{t ? <Tell p={s.id} t={a.topic_id} /> : <span />}</li>; })}</ul> : <Empty title={tx('Nobody is on site')} text={tx('Sites appear here with their first timesheet.')} />}</Section>}

        {!sp.p && last}
      </div>
      {start && can && <SidePanel wide title={tx('Record a talk')} sub={tx('On site it is quicker on the phone: choose the topic, read it out, take a photo of the signed list.')} close={url({ new: undefined })}><TalkForm key={`${sp.t}${sp.c}`} projects={projects.live} topics={choice} crews={crews} lists={lists} me={displayName(profile)} today={today} t={{ ...start, people: start.crew ? crews.find((c) => c.project_id === start.project_id && c.crew === start.crew)?.people : undefined }} /></SidePanel>}
      {sel && <SidePanel wide title={name(sel)} sub={projects.of(sel.project_id)?.name} close={url({ id: undefined })}><div className="space-y-4">
        <Props rows={[[tx('Day'), fmtDay(sel.held_on)], [tx('Who listened'), sel.crew ?? tx('Everybody on site')], [tx('How many people'), sel.people], [tx('Who led it'), sel.led_by], [tx('Length in minutes'), sel.minutes], ...(sel.note ? [[tx('What people asked or reported'), sel.note] as [React.ReactNode, React.ReactNode]] : [])]} />
        {sel.topic_id && topic.get(sel.topic_id) && <ul className="card list-disc space-y-1 py-3 pe-4 ps-8 text-[13px]">{topicPoints(topic.get(sel.topic_id)!, lang).map((p) => <li key={p}>{p}</li>)}</ul>}
        {sel.names && <div className="card p-4"><p className="mb-2 text-[13px] font-semibold">{tx('Who was there')}</p><p className="columns-2 whitespace-pre-line text-[13px]">{sel.names}</p></div>}
        <div className="card p-4"><p className="mb-2 text-[13px] font-semibold">{tx('Photo of the signed list')}</p><Files supabase={supabase} type="hse_talk" id={sel.id} back="/app/site/talks" can={can} /></div>
        {can && <details className="card p-4"><summary className="cursor-pointer text-[13px] font-semibold">{tx('Correct the record')}</summary><div className="mt-3"><TalkForm projects={projects.list} topics={choice} crews={crews} lists={[]} me={sel.led_by} today={today} t={sel} /></div>
          <form action={deleteTalk} className="mt-3"><input type="hidden" name="id" value={sel.id} /><ConfirmButton className="btn-danger" title={tx('Delete this record?')} message={tx('It is the proof that the crew was told. It cannot be brought back.')}>{tx('Delete')}</ConfirmButton></form></details>}
      </div></SidePanel>}
    </div>
  );
}
