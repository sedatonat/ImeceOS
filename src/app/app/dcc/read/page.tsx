import Link from 'next/link';
import { BookOpenCheck, FileQuestion, Hourglass, Inbox } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Bar, Empty, Field, Pill, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { istDay, todayIst } from '@/lib/day';
import { like } from '@/lib/dcc';
import { curProject } from '@/lib/dcc-server';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { READ_STATE, READ_TONE, readState, sortReads, WORK_TYPES, type MyRead, type ReadDoc, type Reader } from '@/lib/reads';
import { loadCrews, loadMyReads, loadReadDocs, loadReaders, loadReadRule, loadUnread } from '@/lib/reads-server';
import { loadRights } from '@/lib/rights';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { Left } from '../../contracts/parts';
import SelectAll from '../SelectAll';
import { confirmRead, dropReaders, remindReaders, saveCrewList, saveReaders } from './actions';

type SP = { p?: string; t?: string; mine?: string; d?: string; edit?: string; new?: string; dq?: string };
type Client = Awaited<ReturnType<typeof requireActive>>['supabase'];
type Url = (o: Partial<SP>) => string;
const AT = '/app/dcc/read', doc = (id: string) => `/app/dcc/documents/${id}`;

/** A method statement in the archive protects nobody. This page tells who has read it, and who still works by the old one. */
export default async function ReadPage(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), [projects, rights, mine] = await Promise.all([loadProjects(supabase), loadRights(supabase, 'dokuman'), loadMyReads(supabase)]);
  const project = projects.of(sp.p) ?? projects.of((await curProject())), can = rights.has('dokuman.reads.change'), [docs, blank] = await Promise.all([loadReadDocs(supabase, project?.id), loadUnread(supabase, addDays(today, -90), project?.id)]);
  const TABS = [{ k: 'mine', l: tx('For me to read'), n: mine.length, tone: mine.length ? ('warn' as const) : undefined }, { k: 'docs', l: tx('Documents'), n: docs.length }, { k: 'blank', l: tx('Nobody was asked'), n: blank.length }], tab = sp.mine ? 'mine' : TABS.some((t) => t.k === sp.t) ? sp.t! : mine.length ? 'mine' : 'docs';
  const url: Url = (o) => { const u = new URLSearchParams(Object.entries({ p: sp.p, t: tab, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return u ? `${AT}?${u}` : AT; };
  const need = docs.reduce((a, d) => a + d.need, 0), done = docs.reduce((a, d) => a + d.done, 0), late = docs.reduce((a, d) => a + d.late, 0), full = docs.filter((d) => readState(d) === 'done').length;
  return (
    <div>
      <PageTitle title={tx('Read and understood')} sub={tx('Who has to know a document, and who confirmed it')}>{can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Ask people to read a document')}</Link>}</PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Waiting for you')} value={mine.length} icon={Inbox} tone={mine.length ? 'warn' : 'ok'} sub={mine.length ? tx('the first one by {d}', { d: fmtDay(mine[0].due_on) }) : tx('you have read everything')} href={url({ t: 'mine' })} />
          <Stat label={tx('Read and confirmed')} value={need ? `${fmtNum(done, 0)}/${fmtNum(need, 0)}` : '—'} icon={BookOpenCheck} bar={need ? { v: done, max: need } : undefined} sub={tx('{a} of {b} documents are read by everybody', { a: full, b: docs.length })} href={url({ t: 'docs' })} />
          <Stat label={tx('Late confirmations')} value={late} icon={Hourglass} tone={late ? 'danger' : 'ok'} sub={tx('the days to read it are over')} href={url({ t: 'docs' })} />
          <Stat label={tx('Nobody was asked')} value={blank.length} icon={FileQuestion} tone={blank.length ? 'warn' : 'ok'} sub={tx('method statements that became valid in 90 days')} href={url({ t: 'blank' })} />
        </StatGrid>
        <section className="card overflow-hidden"><StatusTabs tabs={TABS} cur={tab} href={(k) => url({ t: k })} />
          {tab === 'mine' ? <Mine {...{ list: mine, today, site: (id) => projects.of(id)?.name ?? '—', back: url({}) }} /> : tab === 'docs' ? <Docs {...{ list: sortReads(docs), today, site: (id) => projects.of(id)?.name ?? '—', url, cur: sp.d }} />
            : blank.length ? <ul className="divide-y divide-border/60">{blank.map((d) => <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-[13px]"><span className="min-w-0 flex-1 basis-64"><Link href={doc(d.id)} className="block font-medium hover:text-gold">{d.title}</Link><span className="block text-[12px] text-muted"><span className="code">{d.number}</span> · {projects.of(d.project_id)?.name}</span></span>
              <span className="text-[12px] text-muted">{tx('Rev {r}, valid since {d}', { r: d.site_rev ?? '—', d: fmtDay(d.site_done) })}</span>{can && <Link href={url({ d: d.id })} scroll={false} className="btn-ghost">{tx('Ask people')}</Link>}</li>)}</ul>
              : <Empty title={tx('Every new method statement has its readers')} />}
        </section>
      </div>
      {sp.d && <Panel {...{ supabase, id: sp.d, can, edit: !!sp.edit, today, url }} />}
      {sp.new && can && !sp.d && <Pick {...{ supabase, sp, project: project?.id, url }} />}
    </div>);
}

function Mine({ list, today, site, back }: { list: MyRead[]; today: string; site: (id: string) => string; back: string }) {
  if (!list.length) return <Empty title={tx('Nothing waits for you')} text={tx('When a document changes the way you work, you are asked to read it here.')} />;
  return (
    <ul className="divide-y divide-border/60">{list.map((r) => (
      <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <span className="min-w-0 flex-1 basis-64"><Link href={doc(r.document_id)} className="block text-[14px] font-medium hover:text-gold">{r.title}</Link><span className="block text-[12px] text-muted"><span className="code">{r.number}</span> · {tx('Rev {r}', { r: r.rev ?? '—' })} · {site(r.project_id)}</span>{r.note && <span className="mt-1 block text-[13px]">{r.note}</span>}</span>
        <Left days={dayDiff(today, r.due_on)} />
        {r.opened ? <form action={confirmRead}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={back} /><button className="btn-ghost">{tx('I have read and understood it')}</button></form> : <Link href={doc(r.document_id)} className="btn-ghost">{tx('Open the document')}</Link>}
      </li>))}</ul>);
}

function Docs({ list, today, site, url, cur }: { list: ReadDoc[]; today: string; site: (id: string) => string; url: Url; cur?: string }) {
  if (!list.length) return <Empty title={tx('Nobody has been asked to read a document yet')} text={tx('Choose a method statement and tick the people and crews who work by it. A new revision asks them again by itself.')} />;
  return (
    <ul className="divide-y divide-border/60">{list.map((d) => { const st = readState(d); return (
      <li key={d.document_id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 text-[13px] lg:grid-cols-[minmax(0,1fr)_200px_200px_150px] ${cur === d.document_id ? 'bg-gold/10' : ''}`}>
        <Link href={cur === d.document_id ? url({}) : url({ d: d.document_id })} scroll={false} className="min-w-0 hover:text-gold"><span className="block truncate text-[14px] font-medium">{d.title}</span><span className="block truncate text-[12px] text-muted"><span className="code">{d.number}</span> · {site(d.project_id)}</span></Link>
        <span className="hidden text-[12px] text-muted lg:block">{d.rev ? tx('Rev {r}, valid since {d}', { r: d.rev, d: fmtDay(d.valid_on) }) : tx('no valid revision yet')}{d.newer && <span className="block text-warn">{tx('Rev {r} is being reviewed', { r: d.newer })}</span>}</span>
        <span className="hidden lg:block">{d.need > 0 && <><Bar value={d.done} max={d.need} tone={st === 'done' ? 'ok' : st === 'late' ? 'danger' : 'gold'} h={8} /><span className="mt-1 block text-[12px] text-muted">{tx('{a} of {b} confirmed', { a: d.done, b: d.need })}</span></>}</span>
        <span className="text-end"><Pill tone={READ_TONE[st]}>{READ_STATE[st]}</Pill><span className="mt-1 block text-[12px] text-muted">{d.need > 0 && <span className="lg:hidden">{d.done}/{d.need}{d.due_on ? ' · ' : ''}</span>}{d.due_on && (dayDiff(today, d.due_on) < 0 ? tx('was due on {d}', { d: fmtDay(d.due_on) }) : tx('by {d}', { d: fmtDay(d.due_on) }))}</span></span>
      </li>); })}</ul>);
}

async function Panel({ supabase, id, can, edit, today, url }: { supabase: Client; id: string; can: boolean; edit: boolean; today: string; url: Url }) {
  const [{ data: d }, rule, readers] = await Promise.all([supabase.from('dc_documents').select('id, number, title, project_id, status, projects(name)').eq('id', id).maybeSingle<any>(), loadReadRule(supabase, id), loadReaders(supabase, id)]);
  if (!d) return null;
  const here = url({ d: id }), open = readers.filter((r) => !r.done_at), done = readers.filter((r) => r.done_at), form = can && (edit || !rule);
  return (
    <SidePanel title={d.title} sub={`${d.number} · ${d.projects?.name ?? ''}`} close={url({})}>
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2"><Link href={doc(id)} className="btn-ghost">{tx('Open the document')}</Link>{can && rule && !edit && <Link href={url({ d: id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Change the readers')}</Link>}</div>
        {form ? <Edit {...{ supabase, id, project: d.project_id, rule, today, back: here, close: url({ d: rule ? id : undefined }) }} /> : <>
          {rule?.note && <p className="text-[13px]">{rule.note}</p>}
          {!readers.length && <p className="text-[13px] text-muted">{rule ? tx('Nobody is asked before a revision is approved. As soon as one is, the people on the list get a notice.') : tx('Nobody has to read this document.')}</p>}
          {open.length > 0 && <Section title={tx('Not confirmed yet')} n={open.length} pad={false} action={can && open.some((r) => r.user_id) ? <form action={remindReaders}><input type="hidden" name="document" value={id} /><input type="hidden" name="back" value={here} /><button className="text-[12px] text-gold">{tx('Remind them')}</button></form> : undefined}><ul className="divide-y divide-border/60">{open.map((r) => <Person key={r.id} {...{ r, can, today, back: here }} />)}</ul></Section>}
          {done.length > 0 && <Section title={tx('Read and confirmed')} n={done.length} pad={false}><ul className="divide-y divide-border/60">{done.map((r) => <li key={r.id} className="px-4 py-2.5 text-[13px]"><div className="flex items-start justify-between gap-3"><span className="min-w-0"><span className="block font-medium">{r.crew ?? r.name ?? '—'}</span><span className="block text-[12px] text-muted">{r.crew ? tx('{n} people signed on paper', { n: r.people ?? 0 }) : r.title}{r.note ? ` · ${r.note}` : ''}</span></span><span className="shrink-0 text-[12px] text-muted">{fmtDay(istDay(r.done_at!))}</span></div>
            {r.crew && <details className="mt-1"><summary className="cursor-pointer text-[12px] text-gold">{tx('Signed list')}</summary><div className="mt-2 space-y-2"><Files supabase={supabase} type="dc_read" id={r.id} back={here} can={can} />{can && <form action={saveCrewList}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="undo" value="1" /><input type="hidden" name="back" value={here} /><ConfirmButton className="text-[12px] text-danger" title={tx('Take this signed list back?')} message={tx('The crew counts as not confirmed again.')} confirmLabel={tx('Take it back')}>{tx('Take it back')}</ConfirmButton></form>}</div></details>}</li>)}</ul></Section>}
        </>}
      </div></SidePanel>);
}

function Person({ r, can, today, back }: { r: Reader; can: boolean; today: string; back: string }) {
  return (
    <li className="px-4 py-2.5 text-[13px]"><div className="flex items-start justify-between gap-3"><span className="min-w-0"><span className="block font-medium">{r.crew ?? r.name ?? '—'}</span><span className="block text-[12px] text-muted">{r.crew ? tx('signs a list on paper') : r.opened ? tx('has opened it, did not confirm') : tx('has not opened it yet')}{!r.crew && r.title ? ` · ${r.title}` : ''}</span></span><Left days={dayDiff(today, r.due_on)} /></div>
      {r.crew && can && <details className="mt-1"><summary className="cursor-pointer text-[12px] text-gold">{tx('Enter the signed list')}</summary><form action={saveCrewList} data-reset className="mt-2 grid items-start gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={back} />
        <Field label={tx('People who signed')} required><input name="people" inputMode="numeric" required className="input text-end" /></Field><Field label={tx('Signed on')} required><DateField name="on" required defaultValue={today} max={today} className="input" /></Field><Field label={tx('Note')} wide><input name="note" maxLength={300} className="input" /></Field><div className="sm:col-span-2"><button className="btn-ghost">{tx('Save')}</button></div></form></details>}</li>);
}

async function Edit({ supabase, id, project, rule, today, back, close }: { supabase: Client; id: string; project: string; rule: Awaited<ReturnType<typeof loadReadRule>>; today: string; back: string; close: string }) {
  const [people, now] = await Promise.all([loadPeople(supabase), loadCrews(supabase, project, addDays(today, -30))]), crews = [...new Set([...now, ...(rule?.crews ?? [])])], on = new Set(rule?.users ?? []), list = [...people.list].sort((a, b) => +on.has(b.id) - +on.has(a.id) || a.name.localeCompare(b.name, 'tr'));
  return (
    <div className="space-y-4">
      <form action={saveReaders} className="space-y-4"><input type="hidden" name="document" value={id} /><input type="hidden" name="project" value={project} /><input type="hidden" name="back" value={back} />
        <p className="text-[13px] text-muted">{tx('Tick who works by this document. They are asked now, and again with every new revision that becomes valid.')}</p>
        <div><div className="mb-1.5 flex items-center justify-between gap-3"><p className="text-[13px] font-semibold">{tx('People with an account')}</p><SelectAll name="user" /></div>
          <ul className="max-h-72 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border">{list.map((p) => <li key={p.id}><label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-[13px]"><input type="checkbox" name="user" value={p.id} defaultChecked={on.has(p.id)} /><span className="min-w-0"><span className="block truncate">{p.name}</span>{p.title && <span className="block truncate text-[12px] text-muted">{p.title}</span>}</span></label></li>)}</ul></div>
        {crews.length > 0 && <div><p className="mb-1.5 text-[13px] font-semibold">{tx('Crews that sign a list on paper')}</p><div className="grid gap-x-4 sm:grid-cols-2">{crews.map((c) => <label key={c} className="flex cursor-pointer items-center gap-3 py-1.5 text-[13px]"><input type="checkbox" name="crew" value={c} defaultChecked={rule?.crews.includes(c)} />{c}</label>)}</div></div>}
        <div className="grid items-start gap-3 sm:grid-cols-2"><Field label={tx('Days to read it')}><input name="days" inputMode="numeric" defaultValue={numberInput(rule?.days ?? 7)} className="input text-end" /></Field><Field label={tx('What to look at')} hint={tx('Shown to everybody who is asked')} wide><input name="note" maxLength={300} defaultValue={rule?.note ?? ''} className="input" /></Field></div>
        <div className="flex flex-wrap gap-2"><button className="btn-gold">{rule ? tx('Save') : tx('Ask them')}</button><Link href={close} scroll={false} className="btn-ghost">{tx('Cancel')}</Link></div></form>
      {rule && <form action={dropReaders}><input type="hidden" name="document" value={id} /><ConfirmButton className="text-[12px] text-danger" title={tx('Stop asking for this document?')} message={tx('Open requests disappear. What was confirmed stays.')} confirmLabel={tx('Stop asking')}>{tx('Nobody has to read it any more')}</ConfirmButton></form>}
    </div>);
}

async function Pick({ supabase, sp, project, url }: { supabase: Client; sp: SP; project?: string; url: Url }) {
  let q = supabase.from('v_en_documents').select('id, number, title, site_rev, doc_type').order('number').limit(30);
  if (project) q = q.eq('project_id', project);
  q = sp.dq ? q.or(`number.ilike.${like(sp.dq)},title.ilike.${like(sp.dq)}`) : q.in('doc_type', WORK_TYPES).gte('stage', 2);
  const { data } = await q, list = (data ?? []) as { id: string; number: string; title: string; site_rev: string | null }[];
  return (
    <SidePanel title={tx('Ask people to read a document')} close={url({})}>
      <div className="space-y-4">
        <form className="flex gap-2" data-nodraft><input type="hidden" name="new" value="1" />{sp.p && <input type="hidden" name="p" value={sp.p} />}{sp.t && <input type="hidden" name="t" value={sp.t} />}<input name="dq" defaultValue={sp.dq} placeholder={tx('Number or title')} aria-label={tx('Number or title')} className="input" /><button className="btn-ghost">{tx('Search')}</button></form>
        {list.length ? <ul className="divide-y divide-border/60">{list.map((d) => <li key={d.id}><Link href={url({ d: d.id })} scroll={false} className="block py-2.5 text-[13px] hover:text-gold"><span className="block font-medium">{d.title}</span><span className="block text-[12px] text-muted"><span className="code">{d.number}</span>{d.site_rev ? ` · ${tx('Rev {r}', { r: d.site_rev })}` : ''}</span></Link></li>)}</ul> : <Empty compact title={tx('No document found')} />}
      </div></SidePanel>);
}
