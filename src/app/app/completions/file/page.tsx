import Link from 'next/link';
import { FileSpreadsheet } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Bar, Empty, Field, Pill, Props, Section, Select, SidePanel, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { loadPeople } from '@/lib/claims-server';
import { KIND_NAME, kindsOf, paperState, PKIND_NAME, PSTATE_NAME, PSTATE_TONE, USUAL_PAPERS, type FileCount, type Paper, type PKind } from '@/lib/completions';
import { loadFileCounts, loadPapers, loadProjects, loadSystems, loadVendors } from '@/lib/completions-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PeopleSelect, ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { addPapers, movePaper, savePaper } from '../actions';
import { DayLeft, kindOptions } from '../parts';

type SP = { p?: string; sys?: string; t?: string; v?: string; id?: string; edit?: string; add?: string };

/** The handover file: what our own records already prove, and the papers that somebody still has to bring. */
export default async function HandoverFile(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive();
  const today = todayIst(), projects = await loadProjects(supabase), cur = projects.of(sp.p);
  const [papers, people, vendors, rights, systems, counts] = await Promise.all([loadPapers(supabase, cur?.id), loadPeople(supabase), loadVendors(supabase), loadRights(supabase, 'completions'), cur ? loadSystems(supabase, cur.id) : [], cur ? loadFileCounts(supabase, cur.id) : []]);
  const can = rights.has('completions.papers.change'), sys = new Map(systems.map((s) => [s.id, s])), url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: sp.p, sys: sp.sys, t: sp.t, v: sp.v, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/completions/file${x.size ? `?${x}` : ''}`; };
  const base = papers.filter((p) => (!sp.sys || p.system_id === sp.sys) && (!sp.v || p.vendor_id === sp.v)), byDay = (a: Paper, b: Paper) => (a.needed_on ?? '9999').localeCompare(b.needed_on ?? '9999') || a.title.localeCompare(b.title, 'tr');
  const TABS = (['missing', 'check', 'done'] as const).map((k) => ({ k, l: PSTATE_NAME[k], tone: PSTATE_TONE[k], xs: base.filter((p) => paperState(p) === k).sort(byDay) })), tab = TABS.find((t) => t.k === sp.t) ?? TABS.find((t) => t.xs.length) ?? TABS[0];
  const where = (p: Paper) => (p.system_id ? sys.get(p.system_id)?.name ?? '' : tx('Whole project')), sel = papers.find((p) => p.id === sp.id), selState = sel ? paperState(sel) : 'missing';
  const owes = [...papers.filter((p) => !p.accepted_on && p.vendor_id).reduce((m, p) => m.set(p.vendor_id!, [...(m.get(p.vendor_id!) ?? []), p]), new Map<string, Paper[]>())].map(([v, xs]) => ({ v, xs, late: xs.filter((p) => p.needed_on && p.needed_on < today && !p.received_on).length })).sort((a, b) => b.late - a.late || b.xs.length - a.xs.length);
  const doc = sel?.document_id ? (await supabase.from('dc_documents').select('id, number, title').eq('id', sel.document_id).maybeSingle()).data : null;
  return (
    <div>
      <PageTitle title={tx('Handover file')} sub={tx('What we can prove already, and the papers that are still missing')}>
        <ProjectPick list={projects.list} cur={cur?.id} />
        {cur && <a href={`/api/completions/index/${cur.id}`} className="btn-ghost"><FileSpreadsheet size={15} />{tx('Index in Excel')}</a>}
        {cur && can && <Link href={url({ add: '1', id: undefined })} scroll={false} className="btn-gold">{tx('Add papers')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!cur ? (
          <Section title={tx('Choose a project')} sub={tx('Papers on the list of each project')} pad={false}>
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Project')}</th><th className="w-[30%]">{tx('Accepted')}</th><th className="text-end">{PSTATE_NAME.missing}</th><th className="hidden text-end sm:table-cell">{PSTATE_NAME.check}</th><th className="hidden text-end sm:table-cell">{tx('Late')}</th></tr></thead>
              <tbody>{projects.list.map((p) => ({ p, xs: papers.filter((x) => x.project_id === p.id) })).sort((a, b) => b.xs.length - a.xs.length || a.p.job_no.localeCompare(b.p.job_no)).map(({ p, xs }) => { const n = (k: string) => xs.filter((x) => paperState(x) === k).length, late = xs.filter((x) => !x.received_on && x.needed_on && x.needed_on < today).length; return (
                <tr key={p.id}><td><Link href={url({ p: p.id })} className="font-medium hover:text-gold">{p.name}</Link><span className="block text-[12px] text-muted">{p.job_no}</span></td>
                  <td>{xs.length ? <><Bar value={n('done')} max={xs.length} tone={n('done') === xs.length ? 'ok' : 'gold'} h={6} ticks={false} /><span className="mt-1 block text-[12px] tabular-nums text-muted">{n('done')} / {xs.length}</span></> : <span className="text-[12px] text-muted">{tx('no list yet')}</span>}</td>
                  <td className="text-end tabular-nums">{n('missing')}</td><td className="hidden text-end tabular-nums sm:table-cell">{n('check')}</td><td className={`hidden text-end tabular-nums sm:table-cell ${late ? 'font-semibold text-danger' : ''}`}>{late}</td></tr>); })}</tbody></table></div>
          </Section>
        ) : <>
          <Section title={tx('Our own records')} sub={tx('Counted from the records of quality, commissioning and design. Nobody has to collect these again.')} pad={false}>
            {counts.length ? <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>{tx('System')}</th><th>{tx('Inspections')}</th><th className="hidden sm:table-cell">{tx('Punch items')}</th><th className="hidden md:table-cell">{tx('Commissioning')}</th><th className="hidden lg:table-cell">{tx('Welds')}</th><th className="hidden md:table-cell">{tx('Drawings')}</th><th>{tx('Certificates')}</th></tr></thead>
              <tbody>{systems.map((s) => { const c = counts.find((x) => x.system_id === s.id); return c && (
                <tr key={s.id}><td><Link href={url({ sys: sp.sys === s.id ? undefined : s.id })} scroll={false} className={`font-medium hover:text-gold ${sp.sys === s.id ? 'text-gold' : ''}`}>{s.name}</Link><span className="block text-[12px] text-muted"><span className="code">{s.code}</span></span></td>
                  <Of a={c.inspections_ok} b={c.inspections} /><Of a={c.punch_ok} b={c.punch} hide="sm" /><Of a={c.steps_ok} b={c.steps} hide="md" /><Of a={c.welds_ok} b={c.welds} hide="lg" /><Of a={c.drawings_ok} b={c.drawings} hide="md" /><Of a={c.certs} b={kindsOf(s.kind).length} /></tr>); })}</tbody>
            </table></div> : <Empty compact title={tx('No system in this project yet')} action={<Link href={`/app/qaqc/completions?p=${cur.id}`} className="btn-ghost">{tx('Set up the systems')}</Link>} />}
          </Section>

          <div className={`grid grid-cols-1 items-start gap-4 ${owes.length ? 'xl:grid-cols-[minmax(0,1fr)_320px]' : ''}`}>
            <section className="card overflow-hidden">
              <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.xs.length ? t.tone : undefined }))} cur={tab.k} href={(k) => url({ t: k, id: undefined })} />
              {(sp.sys || sp.v) && <p className="flex flex-wrap items-center gap-2 border-b border-border/60 px-4 py-2 text-[13px] text-muted">{[sp.sys && sys.get(sp.sys)?.name, sp.v && vendors.name(sp.v)].filter(Boolean).join(' · ')}<Link href={url({ sys: undefined, v: undefined })} scroll={false} className="text-gold hover:underline">{tx('Show all')}</Link></p>}
              {tab.xs.length ? <ul className="divide-y divide-border/60">{tab.xs.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <Link href={url({ t: tab.k, id: p.id })} scroll={false} className="min-w-0 flex-1 basis-64 hover:text-gold"><span className="block text-[14px] font-medium">{p.title}</span><span className="block text-[12px] text-muted">{where(p)}{p.vendor_id && <> · {vendors.name(p.vendor_id)}</>}</span></Link>
                  <span className="text-[13px] text-muted">{tab.k === 'missing' ? p.needed_on ? <DayLeft day={p.needed_on} today={today} /> : null : fmtDay(tab.k === 'check' ? p.received_on : p.accepted_on)}</span>
                  {can && tab.k !== 'done' && <form action={movePaper}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="step" value={tab.k === 'missing' ? 'came' : 'accept'} /><input type="hidden" name="back" value={url({ t: tab.k })} /><button className="btn-ghost">{tab.k === 'missing' ? tx('It came') : tx('Accept')}</button></form>}
                </li>))}</ul> : <Empty title={papers.length ? tx('Nothing here') : tx('No paper on the list yet')} text={papers.length ? undefined : tx('Tick the papers the employer asks for at the handover. When the day comes nobody has to remember them.')} action={!papers.length && can && <Link href={url({ add: '1' })} scroll={false} className="btn-gold">{tx('Add papers')}</Link>} />}
            </section>
            {owes.length > 0 && <Section title={tx('Who owes papers')} sub={tx('Ask before the last payment is made')} pad={false}><ul className="divide-y divide-border/60">{owes.slice(0, 12).map((o) => <li key={o.v}><Link href={url({ v: sp.v === o.v ? undefined : o.v, t: undefined })} scroll={false} className={`flex min-h-[44px] items-center justify-between gap-3 px-4 py-2 text-[13px] hover:text-gold ${sp.v === o.v ? 'text-gold' : ''}`}><span className="min-w-0">{vendors.name(o.v)}</span><span className="shrink-0 tabular-nums">{o.xs.length}{o.late > 0 && <span className="text-danger"> · {tx('{n} late', { n: o.late })}</span>}</span></Link></li>)}</ul></Section>}
          </div>
        </>}
      </div>

      {sel && !sp.edit && (
        <SidePanel title={sel.title} sub={<>{cur?.name ?? projects.of(sel.project_id)?.name} · {where(sel)}</>} close={url({ id: undefined })} actions={can ? <Link href={url({ id: sel.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link> : undefined}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2"><Pill tone={PSTATE_TONE[selState]}>{PSTATE_NAME[selState]}</Pill>{selState === 'missing' && sel.needed_on && <DayLeft day={sel.needed_on} today={today} />}</div>
            <Props rows={[[tx('Kind'), PKIND_NAME[sel.kind]], [tx('Needed for'), KIND_NAME[sel.stage]], [tx('Firm that brings it'), vendors.name(sel.vendor_id) ?? false], [tx('In charge'), sel.owner_id ? people.name(sel.owner_id) : false], [tx('Came on'), sel.received_on ? fmtDay(sel.received_on) : false], [tx('Accepted on'), sel.accepted_on ? fmtDay(sel.accepted_on) : false], [tx('Document'), doc ? <Link key="d" href={`/app/dcc/documents/${doc.id}`} className="text-gold hover:underline">{doc.number}</Link> : false]]} />
            {sel.note && <p className="whitespace-pre-line rounded-lg bg-surface-2 p-3 text-[13px]">{sel.note}</p>}
            <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Files')}</p><Files supabase={supabase} type="cm_paper" id={sel.id} back={url({ id: sel.id })} can={can} /></div>
            {can && <div className="flex flex-wrap gap-2 border-t border-border/60 pt-4">{(selState === 'missing' ? [['came', tx('It came'), 'btn-gold']] : selState === 'check' ? [['accept', tx('Accept'), 'btn-gold'], ['back', tx('Send it back'), 'btn-ghost']] : [['open', tx('Take the acceptance back'), 'btn-ghost']]).map(([step, label, look]) => (
              <form key={step} action={movePaper}><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="step" value={step} /><input type="hidden" name="back" value={url({ t: undefined, id: sel.id })} /><button className={look}>{label}</button></form>))}</div>}
          </div>
        </SidePanel>)}

      {sel && sp.edit && can && (
        <SidePanel title={tx('Edit the paper')} sub={where(sel)} close={url({ id: sel.id })} actions={<form action={movePaper}><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="step" value="delete" /><input type="hidden" name="back" value={url({ id: undefined })} /><ConfirmButton className="btn-ghost text-danger" title={tx('Take this paper off the list?')} message={sel.title}>{tx('Delete')}</ConfirmButton></form>}>
          <form action={savePaper} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="project_id" value={sel.project_id} /><input type="hidden" name="back" value={url({ id: sel.id })} />
            <Field label={tx('Paper')} wide required><input name="title" required maxLength={200} defaultValue={sel.title} className="input" /></Field>
            <Field label={tx('Kind')}><KindPick value={sel.kind} /></Field><Field label={tx('Needed for')}><Select name="stage" defaultValue={sel.stage} className="input">{kindOptions(sel.system_id && sys.get(sel.system_id) ? kindsOf(sys.get(sel.system_id)!.kind) : undefined)}</Select></Field>
            <Field label={tx('Needed on')}><DateField name="needed_on" defaultValue={sel.needed_on ?? ''} /></Field><Field label={tx('In charge')}><PeopleSelect name="owner_id" list={people.list} value={sel.owner_id} /></Field>
            <Field label={tx('Firm that brings it')} wide><PeopleSelect name="vendor_id" list={vendors.list} value={sel.vendor_id} /></Field>
            <Field label={tx('Number in document control')} hint={tx('If it is there already, it does not have to be uploaded again.')} wide><input name="document" maxLength={80} defaultValue={doc?.number ?? ''} className="input" /></Field>
            <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={sel.note ?? ''} className="input" /></Field>
            <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
        </SidePanel>)}

      {sp.add && cur && can && (
        <SidePanel wide title={tx('Add papers')} sub={cur.name} close={url({ add: undefined })}>
          <form action={addPapers} className="grid grid-cols-1 gap-5"><input type="hidden" name="project_id" value={cur.id} /><input type="hidden" name="back" value={url({ add: undefined, t: undefined })} />
            {systems.length > 0 && <fieldset><legend className="mb-1 text-[12px] font-semibold text-muted">{tx('For these systems')}</legend><div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">{systems.map((s) => <label key={s.id} className="flex min-h-[36px] items-center gap-2 text-[14px]"><input type="checkbox" name="system" value={s.id} defaultChecked={sp.sys ? sp.sys === s.id : !s.parent_id} className="h-4 w-4" />{s.name}</label>)}</div></fieldset>}
            {(['system', 'project'] as const).map((of) => <fieldset key={of}><legend className="mb-1 text-[12px] font-semibold text-muted">{of === 'system' ? tx('For each system') : tx('Once for the whole project')}</legend><div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">{USUAL_PAPERS.map((u, i) => u.of === of && <label key={u.title} className="flex min-h-[36px] items-center gap-2 text-[14px]"><input type="checkbox" name="pick" value={i} defaultChecked={of === 'system'} className="h-4 w-4" />{u.title}</label>)}</div></fieldset>)}
            <details className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-[14px] font-medium">{tx('Another paper')}</summary><div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label={tx('Paper')}><input name="title" maxLength={200} className="input" /></Field><Field label={tx('Kind')}><KindPick value="other" /></Field></div></details>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label={tx('Needed on')}><DateField name="needed_on" /></Field><Field label={tx('In charge')}><PeopleSelect name="owner_id" list={people.list} value={user.id} /></Field><Field label={tx('Firm that brings it')} wide><PeopleSelect name="vendor_id" list={vendors.list} /></Field></div>
            <button className="btn-gold">{tx('Put them on the list')}</button></form>
        </SidePanel>)}
    </div>
  );
}

const KindPick = ({ value }: { value: PKind }) => <select name="kind" defaultValue={value} className="input">{(Object.keys(PKIND_NAME) as PKind[]).map((k) => <option key={k} value={k}>{PKIND_NAME[k]}</option>)}</select>;
/** "52 of 78", green when complete; a dash when there is nothing to count. */
const Of = ({ a, b, hide }: { a: FileCount['punch']; b: number; hide?: 'sm' | 'md' | 'lg' }) => <td className={`tabular-nums ${hide === 'sm' ? 'hidden sm:table-cell' : hide === 'md' ? 'hidden md:table-cell' : hide === 'lg' ? 'hidden lg:table-cell' : ''}`}>{b ? <span className={a >= b ? 'text-ok' : ''}>{a} / {b}</span> : <span className="text-muted">—</span>}</td>;
