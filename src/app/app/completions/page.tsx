import Link from 'next/link';
import { CalendarClock, CircleAlert, PenLine, ShieldCheck } from 'lucide-react';
import DateField from '@/components/DateField';
import { Bar, Empty, Field, More, Pill, Section, SidePanel, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { blockHref, blockText, isLate, KIND_NAME, KINDS, nextOf, paperState, PSTATE_NAME, PSTATE_TONE, SSTATE_NAME, SSTATE_TONE, STATE_NAME, STATE_TONE, stepState, type Cell, type Kind } from '@/lib/completions';
import { loadBoard, loadPapers, loadProjects, loadSteps } from '@/lib/completions-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PeopleSelect, ProjectPick } from '../contracts/parts';
import { PageTitle } from '../supply-chain/PageTitle';
import { daysFromContract, saveTarget } from './actions';
import { Blocks, CellBox, DayLeft, KindHead } from './parts';

type SP = { p?: string; s?: string; k?: string; w?: string };

/** What stands between each system and its next signature, and by which day. */
export default async function Completions(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), projects = await loadProjects(supabase), cur = projects.of(sp.p);
  const [board, people, rights] = await Promise.all([loadBoard(supabase, cur?.id), loadPeople(supabase), loadRights(supabase, 'completions')]);
  const can = rights.has('completions.plan.change'), all = board.cells, open = all.filter((c) => c.state !== 'signed'), signed = all.length - open.length;
  const late = open.filter((c) => isLate(c, today)), ready = open.filter((c) => c.state === 'ready'), sent = open.filter((c) => c.state === 'sent'), soon = open.filter((c) => c.planned && c.planned >= today && c.planned <= addDays(today, 30)), dayless = open.filter((c) => !c.planned);
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: sp.p, w: sp.w, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/completions${x.size ? `?${x}` : ''}`; };
  const order = (c: Cell) => c.planned ?? '9999', next = nextOf(all).filter((c) => cur || c.planned || c.state === 'ready' || c.state === 'sent').sort((a, b) => order(a).localeCompare(order(b)) || a.sys.code.localeCompare(b.sys.code)), shown = sp.w === 'all' ? next : next.slice(0, 8);
  const sel = all.find((c) => c.sys.id === sp.s && c.kind === sp.k), [steps, papers] = sel ? await Promise.all([loadSteps(supabase, sel.sys.project_id), loadPapers(supabase, sel.sys.project_id)]) : [[], []];
  const mySteps = steps.filter((x) => x.system_id === sel?.sys.id && x.stage === sel.kind).sort((a, b) => a.planned_on.localeCompare(b.planned_on)), myPapers = papers.filter((x) => x.system_id === sel?.sys.id && x.stage === sel.kind);
  const kinds = KINDS.filter((k) => all.some((c) => c.kind === k)), name = (id: string) => { const p = projects.of(id); return p ? `${p.job_no} · ${p.name}` : '—'; };
  const byProject = projects.list.map((p) => ({ p, cs: all.filter((c) => c.sys.project_id === p.id) })).filter((x) => x.cs.length);
  return (
    <div>
      <PageTitle title={tx('Commissioning and handover')} sub={tx('What stands between each system and its next signature')}>
        <ProjectPick list={projects.list} cur={cur?.id} />
        <Link href={`/app/completions/weeks${cur ? `?p=${cur.id}` : ''}`} className="btn-gold">{tx('Week plan')}</Link>
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!board.systems.length ? <div className="card"><Empty title={tx('No system in this project yet')} text={tx('A system is the part that is handed over on its own: a building, the electricity, the fire line. They are set up once on the certificates page.')} action={<Link href={`/app/qaqc/completions${cur ? `?p=${cur.id}` : ''}`} className="btn-gold">{tx('Set up the systems')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Certificates signed')} value={signed} icon={ShieldCheck} tone="ok" sub={tx('of {n} certificates', { n: all.length })} bar={{ v: signed, max: all.length }} />
            <Stat label={tx('Day has passed')} value={late.length} icon={CircleAlert} tone={late.length ? 'danger' : undefined} sub={dayless.length ? tx('{n} more have no day', { n: dayless.length }) : tx('every certificate has a day')} href="#next" />
            <Stat label={tx('Within 30 days')} value={soon.length} icon={CalendarClock} tone={soon.some((c) => c.state === 'blocked') ? 'warn' : undefined} sub={soon.length ? tx('something still stands before {n} of them', { n: soon.filter((c) => c.state === 'blocked').length }) : tx('no signature is due')} href="#next" />
            <Stat label={tx('Can be signed today')} value={ready.length} icon={PenLine} tone={ready.length ? 'gold' : undefined} sub={sent.length ? tx('{n} more wait for the employer', { n: sent.length }) : ready.length ? tx('nothing stands before them any more') : tx('none yet')} href="#next" />
          </StatGrid>

          <div id="next" className="scroll-mt-4">
            <Section title={tx('Next signatures')} sub={tx('The next certificate of each system, the closest day first')} pad={false} action={next.length > 8 ? <More href={url({ w: sp.w === 'all' ? undefined : 'all' })}>{sp.w === 'all' ? tx('Show less') : tx('All {n}', { n: next.length })}</More> : undefined}>
              {shown.length ? <ul className="divide-y divide-border/60">{shown.map((c) => (
                <li key={c.sys.id} className="grid grid-cols-1 items-center gap-x-4 gap-y-2 px-4 py-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)_350px]">
                  <Link href={url({ p: c.sys.project_id, s: c.sys.id, k: c.kind })} className="min-w-0 hover:text-gold"><span className="block text-[14px] font-medium">{c.sys.name}</span><span className="block text-[12px] text-muted">{!cur && <>{name(c.sys.project_id)} · </>}{KIND_NAME[c.kind]}</span></Link>
                  <Blocks c={c} />
                  <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] lg:grid lg:grid-cols-[200px_1fr]"><DayLeft day={c.planned} today={today} />{c.owner && <span className="text-[12px] text-muted lg:text-end">{people.name(c.owner)}</span>}</span>
                </li>))}</ul> : <Empty compact title={tx('No certificate has a day yet')} text={tx('Choose a project; its days can be counted back from the end of the contract with one button.')} />}
            </Section>
          </div>

          {cur ? (
            <Section title={tx('All systems')} sub={tx('Each box is one certificate: its day and what is still open. Click for the list.')} pad={false}
              action={can && dayless.length > 0 && <form action={daysFromContract}><input type="hidden" name="project_id" value={cur.id} /><input type="hidden" name="back" value={url({})} /><button className="btn-ghost">{tx('Take the days from the contract')}</button></form>}>
              <div className="hidden overflow-x-auto md:block"><table className="tbl">
                <thead><tr><th>{tx('System')}</th>{kinds.map((k) => <th key={k} className="min-w-[128px]"><KindHead k={k} /></th>)}</tr></thead>
                <tbody>{board.systems.map((s) => <tr key={s.id}><td className={s.parent_id ? 'ps-8' : ''}><span className="block font-medium">{s.name}</span><span className="code text-[12px] text-muted">{s.code}</span></td>{kinds.map((k) => { const c = all.find((x) => x.sys.id === s.id && x.kind === k); return <td key={k} className="!p-1.5">{c && <CellBox c={c} today={today} on={sel === c} href={url({ s: s.id, k })} />}</td>; })}</tr>)}</tbody>
              </table></div>
              <ul className="divide-y divide-border/60 md:hidden">{board.systems.map((s) => <li key={s.id} className="px-4 py-3"><p className="text-[14px] font-medium">{s.name} <span className="code text-[12px] font-normal text-muted">{s.code}</span></p><div className="mt-2 grid grid-cols-2 gap-2">{all.filter((c) => c.sys.id === s.id).map((c) => <div key={c.kind}><span className="mb-0.5 block truncate text-[11px] text-muted">{KIND_NAME[c.kind]}</span><CellBox c={c} today={today} href={url({ s: s.id, k: c.kind })} /></div>)}</div></li>)}</ul>
            </Section>
          ) : (
            <Section title={tx('By project')} sub={tx('Signed certificates out of all; red: the day has passed')} pad={false}>
              <div className="overflow-x-auto"><table className="tbl">
                <thead><tr><th>{tx('Project')}</th><th className="md:hidden">{tx('Signed')}</th>{kinds.map((k) => <th key={k} className="hidden min-w-[104px] md:table-cell"><KindHead k={k} /></th>)}</tr></thead>
                <tbody>{byProject.map(({ p, cs }) => { const done = cs.filter((c) => c.state === 'signed').length, over = cs.filter((c) => isLate(c, today)).length; return (
                  <tr key={p.id}><td><Link href={url({ p: p.id })} className="font-medium hover:text-gold">{p.name}</Link><span className="block text-[12px] text-muted">{p.job_no}</span></td>
                    <td className="tabular-nums md:hidden">{done} / {cs.length}{over > 0 && <span className="block text-[12px] text-danger">{tx('{n} late', { n: over })}</span>}</td>
                    {kinds.map((k) => { const xs = cs.filter((c) => c.kind === k), ok = xs.filter((c) => c.state === 'signed').length, bad = xs.filter((c) => isLate(c, today)).length; return (
                      <td key={k} className="hidden md:table-cell">{xs.length ? <><Bar value={ok} max={xs.length} tone={bad ? 'danger' : ok === xs.length ? 'ok' : 'gold'} h={6} ticks={false} /><span className="mt-1 block text-[12px] tabular-nums text-muted">{ok} / {xs.length}{bad > 0 && <span className="text-danger"> · {tx('{n} late', { n: bad })}</span>}</span></> : <span className="text-muted">—</span>}</td>); })}</tr>); })}</tbody>
              </table></div>
            </Section>)}
        </>}
      </div>

      {sel && (
        <SidePanel title={sel.sys.name} sub={<><span className="code">{sel.sys.code}</span> · {KIND_NAME[sel.kind as Kind]} · {projects.of(sel.sys.project_id)?.name}</>} close={url({})} actions={<Link href={`/app/qaqc/completions?p=${sel.sys.project_id}&id=${sel.sys.id}`} className={sel.state === 'ready' ? 'btn-gold' : 'btn-ghost'}>{sel.state === 'ready' ? tx('Go and sign') : tx('Certificate')}</Link>}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3"><Pill tone={isLate(sel, today) ? 'danger' : STATE_TONE[sel.state]}>{STATE_NAME[sel.state]}</Pill>{sel.state === 'signed' ? <span className="text-[13px] text-muted">{fmtDay(sel.cert?.signed_on)}</span> : <span className="text-[13px]"><DayLeft day={sel.planned} today={today} /></span>}</div>
            {sel.state !== 'signed' && <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('What still stands before the signature')}</p>
              {sel.blocks.length ? <ul className="divide-y divide-border/60">{sel.blocks.map((b) => <li key={b.w}><Link href={blockHref(b, sel.sys)} className="flex min-h-[44px] items-center justify-between gap-3 text-[14px] hover:text-gold"><span>{blockText(b)}</span><span aria-hidden className="text-muted">→</span></Link></li>)}</ul> : <p className="text-[13px] text-muted">{sel.state === 'sent' ? tx('We signed. The employer has to sign now.') : tx('Nothing. It can be signed.')}</p>}</div>}
            {(sel.state !== 'signed' || mySteps.length > 0) && <div><p className="mb-2 flex items-center justify-between text-[12px] font-semibold text-muted">{tx('Commissioning steps')}{can && sel.state !== 'signed' && <Link href={`/app/completions/weeks?p=${sel.sys.project_id}&add=${sel.sys.id}&k=${sel.kind}`} className="font-normal text-gold hover:underline">{tx('Add steps')}</Link>}</p>
              {mySteps.length ? <ul className="divide-y divide-border/60">{mySteps.map((x) => { const st = stepState(x, today); return <li key={x.id}><Link href={`/app/completions/weeks?p=${sel.sys.project_id}&id=${x.id}`} className="flex min-h-[44px] items-center justify-between gap-3 text-[13px] hover:text-gold"><span className="min-w-0">{x.title}<span className="block text-[12px] text-muted">{fmtDay(x.done_on ?? x.planned_on)}</span></span><Pill tone={SSTATE_TONE[st]}>{SSTATE_NAME[st]}</Pill></Link></li>; })}</ul> : <p className="text-[13px] text-muted">{tx('No step is planned for this certificate.')}</p>}</div>}
            {myPapers.length > 0 && <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Handover papers')}</p><ul className="divide-y divide-border/60">{myPapers.map((x) => { const st = paperState(x); return <li key={x.id}><Link href={`/app/completions/file?p=${sel.sys.project_id}&id=${x.id}`} className="flex min-h-[44px] items-center justify-between gap-3 text-[13px] hover:text-gold">{x.title}<Pill tone={PSTATE_TONE[st]}>{PSTATE_NAME[st]}</Pill></Link></li>; })}</ul></div>}
            {can && sel.state !== 'signed' && <details open={!sel.planned} className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-[14px] font-medium">{tx('Day and person')}</summary>
              <form action={saveTarget} className="mt-3 grid grid-cols-1 gap-3"><input type="hidden" name="system_id" value={sel.sys.id} /><input type="hidden" name="kind" value={sel.kind} /><input type="hidden" name="project_id" value={sel.sys.project_id} /><input type="hidden" name="back" value={url({ s: sel.sys.id, k: sel.kind })} />
                <Field label={tx('Must be signed by')}><DateField name="planned_on" defaultValue={sel.planned ?? ''} /></Field>
                <Field label={tx('Who brings it there')} hint={tx('Gets a reminder a week before, and hears when nothing stands in the way any more.')}><PeopleSelect name="owner_id" list={people.list} value={sel.owner} /></Field>
                <Field label={tx('Note')}><input name="note" maxLength={500} defaultValue={sel.note ?? ''} className="input" /></Field>
                <button className={sel.state === 'ready' ? 'btn-ghost' : 'btn-gold'}>{tx('Save')}</button></form></details>}
            {sel.owner && !can && <p className="text-[13px] text-muted">{tx('In charge')}: {people.name(sel.owner)}</p>}
            {isLate(sel, today) && sel.planned && <p className="text-[12px] text-danger">{tx('The day passed {n} days ago.', { n: dayDiff(sel.planned, today) })}</p>}
          </div>
        </SidePanel>)}
    </div>
  );
}
