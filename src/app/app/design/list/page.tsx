import Link from 'next/link';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { Empty, Field, Pill, Select, SidePanel, StatusTabs, Stepper, type Step } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { isLate, isSoon, LAST_NAME, noDate, PLACE_NAME, PLACE_TONE, STEP_NAME, stepsOf, waitingDays, type Doc } from '@/lib/design';
import { loadDocs, loadNames, loadProjects, loadWorks } from '@/lib/design-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PeopleSelect } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { addList, datesFromWork, savePlan } from '../actions';
import { DocHead, DocRow } from '../parts';
import Needs from './Needs';
import { only } from '@/lib/only';

type SP = { p?: string; t?: string; q?: string; disc?: string; mine?: string; id?: string; activity?: string; paste?: string; all?: string };
const PAGE = 100;

/** Every drawing and calculation with its days, its person and the work that waits for it. */
export default async function DrawingList(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive();
  const today = todayIst(), projects = await loadProjects(supabase), cur = projects.of(sp.p), ids = cur ? [cur.id] : projects.live.map((p) => p.id);
  const [docs, names, people, rights] = await Promise.all([loadDocs(supabase, ids), loadNames(supabase), loadPeople(supabase), loadRights(supabase, 'design')]);
  const can = rights.has('design.plan.change'), needs = can || (!!sp.activity && (await loadRights(supabase, 'saha')).has('saha.pl_constraints.change')), url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: sp.p, t: sp.t, q: sp.q, disc: sp.disc, mine: sp.mine, all: sp.all, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/design/list${x.size ? `?${x}` : ''}`; };
  const q = (sp.q ?? '').toLocaleLowerCase('tr'), base = docs.filter((d) => (!sp.disc || d.discipline === sp.disc) && (!sp.mine || d.owner_id === user.id) && (!q || `${d.number} ${d.title} ${d.area ?? ''}`.toLocaleLowerCase('tr').includes(q)));
  const TABS: { k: string; l: string; tone?: 'danger' | 'warn' | 'gold'; f: (d: Doc) => boolean }[] = [
    { k: 'late', l: tx('Late'), tone: 'danger', f: (d) => isLate(d, today) }, { k: 'soon', l: tx('Next 4 weeks'), tone: 'gold', f: (d) => isSoon(d, today) }, { k: 'review', l: PLACE_NAME.review, f: (d) => d.place === 'review' },
    { k: 'revise', l: PLACE_NAME.revise, tone: 'warn', f: (d) => d.place === 'revise' }, { k: 'undated', l: tx('No day yet'), f: noDate }, { k: 'done', l: PLACE_NAME.done, f: (d) => d.place === 'done' }, { k: 'all', l: tx('All'), f: () => true }];
  const counts = TABS.map((t) => ({ ...t, n: base.filter(t.f).length })), tab = counts.find((t) => t.k === sp.t) ?? (q ? counts[6] : counts.find((t) => t.n) ?? counts[6]);
  const wait = (d: Doc) => waitingDays(d, today), list = base.filter(tab.f).sort((a, b) => tab.k === 'review' || tab.k === 'revise' ? wait(b) - wait(a) : tab.k === 'done' || tab.k === 'all' ? a.number.localeCompare(b.number) : (a.next_on ?? '9').localeCompare(b.next_on ?? '9') || a.number.localeCompare(b.number));
  const shown = sp.all ? list : list.slice(0, PAGE), sel = sp.id ? docs.find((d) => d.id === sp.id) : undefined;
  const works = sp.activity || sel ? await loadWorks(supabase, sel ? [sel.project_id] : ids, docs, today, 400) : [], work = works.find((w) => w.id === sp.activity), waiting = sel ? works.filter((w) => w.docs.some((d) => d.id === sel.id)) : [];
  const step = (i: number, on: string | null, done: string | null): Step => ({ label: STEP_NAME[i], state: done ? 'done' : sel!.stage === i ? (on && on < today ? 'bad' : 'current') : 'todo', sub: done ? <>{fmtDay(done)}{on && done > on && <span className="text-danger"> · {tx('{n} days late', { n: dayDiff(on, done) })}</span>}</> : on ? fmtDay(on) : tx('No day yet') });
  return (
    <div>
      <PageTitle title={tx('Drawing list')} sub={tx('What must be issued, by whom, by when, and which work waits for it')}>
        {can && <Link href={url({ paste: '1' })} scroll={false} className="btn-ghost">{tx('Paste a list')}</Link>}
        {can && cur && <form action={datesFromWork}><input type="hidden" name="project_id" value={cur.id} /><input type="hidden" name="back" value={url({})} /><ConfirmButton className="btn-ghost" title={tx('Take the days from the work programme?')} message={tx('Drawings a work waits for and that have no day yet get one: two weeks before the work starts. Days that are already there stay.')} confirmLabel={tx('Take the days')}>{tx('Days from the programme')}</ConfirmButton></form>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex flex-wrap items-center gap-2" data-nodraft>
          {sp.t && <input type="hidden" name="t" value={sp.t} />}
          <select name="p" defaultValue={cur?.id ?? ''} aria-label={tx('Project')} className="input !w-56"><option value="">{tx('All projects')}</option>{projects.list.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
          <select name="disc" defaultValue={sp.disc ?? ''} aria-label={tx('Discipline')} className="input !w-44"><option value="">{tx('All disciplines')}</option>{names.disciplines.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}</select>
          <input name="q" defaultValue={sp.q} placeholder={tx('Number or name')} aria-label={tx('Number or name')} className="input !w-52" />
          <label className="flex min-h-[40px] items-center gap-2 text-[13px]"><input type="checkbox" name="mine" value="1" defaultChecked={!!sp.mine} />{tx('Mine only')}</label>
          <button className="btn-ghost">{tx('Show')}</button>
        </form>
        <section className="card overflow-hidden">
          <StatusTabs tabs={counts.map((t) => ({ k: t.k, l: t.l, n: t.n, tone: t.n ? t.tone : undefined }))} cur={tab.k} href={(k) => url({ t: k, all: undefined })} />
          {shown.length ? <div className="overflow-x-auto"><table className="tbl"><DocHead /><tbody>{shown.map((d) => <DocRow key={d.id} d={d} today={today} href={url({ t: tab.k, id: d.id })} disc={names.disc(d.discipline)} person={people.name(d.owner_id)} job={cur ? undefined : projects.of(d.project_id)?.job_no} />)}</tbody></table></div>
            : <Empty title={tab.k === 'late' ? tx('Nothing is late') : tx('No drawing here')} text={docs.length ? undefined : tx('Paste the drawing list from Excel; each drawing gets a number and waits for its file.')} />}
          {list.length > shown.length && <p className="border-t border-border px-4 py-3 text-center text-[13px]"><Link href={url({ t: tab.k, all: '1' })} scroll={false} className="text-gold hover:underline">{tx('Show all {n}', { n: list.length })}</Link></p>}
        </section>
      </div>

      {sel && !work && (
        <SidePanel title={sel.title} sub={<><span className="code">{sel.number}</span> · {projects.of(sel.project_id)?.name}</>} close={url({ t: tab.k })}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2"><Pill tone={PLACE_TONE[sel.place]}>{PLACE_NAME[sel.place]}</Pill>{(sel.place === 'review' || sel.place === 'revise') && <span className="text-[13px] text-muted">{tx('for {n} days', { n: waitingDays(sel, today) })}</span>}{sel.cur_rev && sel.stage > 0 && <span className="text-[13px] text-muted">{tx('Rev {r}', { r: sel.cur_rev })}</span>}</div>
            <Stepper steps={[step(0, sel.first_on, sel.first_done), step(1, sel.approval_on, sel.approval_done), step(2, sel.site_on, sel.site_done)].slice(0, stepsOf(sel))} />
            {!!waiting.length && <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Works that wait for it')}</p><ul className="divide-y divide-border/60">{waiting.map((w) => <li key={w.id} className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]"><span className="min-w-0">{w.name}</span><span className={`shrink-0 text-[12px] ${w.start < today ? 'text-danger' : 'text-muted'}`}>{fmtDay(w.start)}</span></li>)}</ul></div>}
            {can ? <form action={savePlan} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input type="hidden" name="document_id" value={sel.id} /><input type="hidden" name="back" value={url({ t: tab.k, id: sel.id })} />
              <Field label={tx('Ends with')} wide><select name="last_stage" defaultValue={sel.last_stage} className="input">{Object.entries(LAST_NAME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field label={tx('First issue')}><DateField name="first_on" defaultValue={sel.first_on ?? ''} /></Field>
              <Field label={tx('Approval')}><DateField name="approval_on" defaultValue={sel.approval_on ?? ''} /></Field>
              <Field label={tx('Release for the site')} hint={tx('Fill only this one and the earlier days are counted back.')}><DateField name="site_on" defaultValue={sel.site_on ?? ''} /></Field>
              <Field label={tx('In charge')}><PeopleSelect name="owner_id" list={people.list} value={sel.owner_id} /></Field>
              <details className="sm:col-span-2" open={!!sel.note}><summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{tx('More details')}</summary><div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label={tx('Weight')} hint={tx('A large drawing can count more than a small one.')}><input name="weight" inputMode="decimal" defaultValue={numberInput(sel.weight)} className="input" /></Field>
                <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={500} defaultValue={sel.note ?? ''} className="input" /></Field></div></details>
              <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
            </form> : <p className="text-[13px] text-muted">{tx('In charge')}: {people.name(sel.owner_id)}</p>}
            <p className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-3 text-[13px]"><Link href={`/app/dcc/documents/${sel.id}`} className="text-gold hover:underline">{tx('Open in the register')}</Link>{sel.stage === 3 && <Link href={`/app/dcc/prints?p=${sel.project_id}&new=1&doc=${sel.id}`} className="text-gold hover:underline">{tx('Hand out a print')}</Link>}</p>
          </div>
        </SidePanel>)}

      {work && (
        <SidePanel wide title={tx('Which drawings does this work need?')} sub={<>{work.name} · {tx('starts on {d}', { d: fmtDay(work.start) })}</>} close={sp.t || sp.q ? url({}) : `/app/design${cur ? `?p=${cur.id}` : ''}`}>
          <Needs activity={work.id} back={`/app/design/list?p=${work.project_id}&activity=${work.id}`} can={needs} had={work.docs.map((d) => d.id)} first={work.wps ?? ''}
            docs={docs.filter((d) => d.project_id === work.project_id).map((d) => ({ id: d.id, number: d.number, title: d.title, disc: names.disc(d.discipline), drawing: d.doc_type === 'DWG' || d.doc_type === 'MOD', wps: d.wps_code ?? '', place: PLACE_NAME[d.place], tone: PLACE_TONE[d.place], on: d.place !== 'done' && d.next_on ? fmtDay(d.next_on) : '' }))} />
        </SidePanel>)}

      {sp.paste && can && (
        <SidePanel title={tx('Paste a list')} sub={tx('Copy the rows from Excel, with the column titles if there are any.')} close={url({})}>
          <form action={addList} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={tx('Project')} wide required><Select name="project_id" required defaultValue={cur?.id ?? only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></Field>
            <Field label={tx('Discipline')} hint={tx('For rows that do not say it')}><select name="discipline" className="input">{names.disciplines.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}</select></Field>
            <Field label={tx('Document type')} hint={tx('For rows that do not say it')}><select name="doc_type" defaultValue="DWG" className="input">{names.types.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}</select></Field>
            <Field label={tx('Rows')} wide required hint={tx('Titles it knows: No, Name, Discipline, Type, Area, First issue, Approval, Site, Weight. A row with only a name and one day is enough: that day is the release for the site.')}><textarea name="text" required rows={12} className="input font-mono text-[12px]" placeholder={'A blok temel planı\t15.02.2027'} /></Field>
            <p className="text-[12px] text-muted sm:col-span-2">{tx('A number that is already in the register only gets its days; nothing is opened twice.')}</p>
            <button className="btn-gold sm:col-span-2">{tx('Add to the list')}</button>
          </form>
        </SidePanel>)}
    </div>
  );
}
