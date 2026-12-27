import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CalendarPlus, ClipboardX, FileWarning, GraduationCap, Settings2 } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { Bar, Empty, Field, Pill, Props, Section, Select, SidePanel, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addDays } from '@/lib/claims';
import { nextDay } from '@/lib/day-plan-server';
import { addMonths } from '@/lib/completions';
import { loadProjects } from '@/lib/design-server';
import { todayIst } from '@/lib/day';
import { fmtDay, fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { could, gapRows, open, PAPER_KIND, PAPER_SCOPE, PAPER_STATE, STATE_TONE, sumGaps, TRAINING_STATE, TRAINING_TONE, trainingState, wants, type Paper, type PaperPerson, type Training } from '@/lib/papers';
import { employeeNames, loadGaps, loadNoRule, loadPaperPeople, loadPapers, loadTraining, loadTrainings } from '@/lib/papers-server';
import { loadRights } from '@/lib/rights';
import { tx } from '@/lib/tx';
import SelectAll from '../../dcc/SelectAll';
import { PageTitle } from '../../supply-chain/PageTitle';
import { dropTraining, holdTraining, saveExempt, savePaper, saveTraining } from './actions';
import { Cell, Legend } from './parts';

type SP = { p?: string; paper?: string; all?: string; t?: string; e?: string; rules?: string; edit?: string; name?: string };
type Client = Awaited<ReturnType<typeof requireActive>>['supabase'];
type Projects = Awaited<ReturnType<typeof loadProjects>>;
const AT = '/app/hr/training', MOST = 300;

/** Which job needs which paper, who has it, and on which day the ones without it are trained. */
export default async function TrainingPage(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'hr'), today = todayIst();
  if (!rights.has('hr.employees.view')) redirect('/app/hr');
  const [papers, projects, trainings] = await Promise.all([loadPapers(supabase), loadProjects(supabase), loadTrainings(supabase, addDays(today, -60))]);
  const site = sp.p === 'office' ? 'office' : projects.of(sp.p)?.id ?? null, plan = rights.has('hr.trainings.change'), change = rights.has('hr.papers.change'), name = (id: string | null) => (id ? projects.of(id)?.name ?? '—' : tx('Head office'));
  const url = (o: Partial<Record<keyof SP, string | null>>) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ p: site, paper: sp.paper, all: sp.all, ...o })) if (v) u.set(k, v); const s = u.toString(); return s ? `${AT}?${s}` : AT; };
  const ctx = { supabase, papers, projects, trainings, today, name, url, plan, sp };
  return (
    <div>
      <PageTitle title={tx('Training table')} sub={tx('Which job needs which paper, who has it, and when the others are trained')}>
        <Link href={url({ rules: '1' })} scroll={false} className="btn-ghost"><Settings2 size={14} aria-hidden /> {tx('Papers and rules')}</Link>
      </PageTitle>
      {!papers.length ? <div className="p-4 sm:p-6"><Empty title={tx('No rule yet: which job needs which paper?')} text={tx('Start from the papers that are on the personnel cards already.')} action={change ? <Link href={url({ rules: '1' })} className="btn-gold">{tx('Write the first rule')}</Link> : undefined} /></div>
        : site ? <Site {...ctx} site={site} /> : <All {...ctx} />}
      {sp.t && <TrainingPanel {...ctx} id={sp.t} />}
      {sp.e && !sp.t && <Person {...ctx} id={sp.e} />}
      {sp.rules && <Rules supabase={supabase} change={change} close={url({})} edit={sp.edit} name={sp.name} />}
    </div>);
}
type Ctx = { supabase: Client; papers: Paper[]; projects: Projects; trainings: Training[]; today: string; name: (id: string | null) => string; url: (o: Partial<Record<keyof SP, string | null>>) => string; plan: boolean; sp: SP };

async function All({ supabase, papers, trainings, today, name, url }: Ctx) {
  const gaps = await loadGaps(supabase), rows = gapRows(gaps, papers), all = sumGaps(gaps), late = trainings.filter((t) => trainingState(t, today) === 'late'), next = trainings.filter((t) => ['planned', 'today'].includes(trainingState(t, today)));
  const col = papers.map((p) => sumGaps(gaps.filter((g) => g.paper_id === p.id)));
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <StatGrid>
        <Stat label={tx('Papers missing or run out')} value={fmtNum(open(all), 0)} icon={ClipboardX} tone={open(all) ? 'danger' : 'ok'} sub={tx('{a} have run out, {b} were never there', { a: fmtNum(all.expired, 0), b: fmtNum(all.missing, 0) })} />
        <Stat label={tx('Run out soon')} value={fmtNum(all.soon, 0)} icon={FileWarning} tone={all.soon ? 'warn' : 'ok'} sub={tx('the renewal should start now')} />
        <Stat label={tx('Already arranged')} value={fmtNum(all.booked, 0)} icon={CalendarPlus} sub={tx('booked for a training or asked for at an office')} bar={open(all) + all.soon ? { v: all.booked, max: open(all) + all.soon } : undefined} />
        <Stat label={tx('Trainings planned')} value={next.length} icon={GraduationCap} tone={late.length ? 'danger' : undefined} sub={late.length ? tx('for {n} past trainings no paper was entered', { n: late.length }) : next[0] ? tx('the next one on {d}', { d: fmtDay(next[0].day) }) : tx('none is planned')} />
      </StatGrid>
      <Section title={tx('Where papers are missing')} sub={tx('People without a valid paper. Press a number to see who they are.')} pad={false}>
        <div className="hidden overflow-x-auto sm:block"><table className="tbl w-full"><thead><tr><th>{tx('Site')}</th>{papers.map((p) => <th key={p.id} className="min-w-[96px] !whitespace-normal text-end align-bottom">{p.name}</th>)}<th className="text-end align-bottom">{tx('Together')}</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.id ?? 'office'}><td><Link href={url({ p: r.id ?? 'office' })} className="font-medium hover:text-gold">{name(r.id)}</Link><span className="block text-[12px] text-muted">{tx('{n} papers needed', { n: fmtNum(r.sum.need, 0) })}</span></td>
              {r.cells.map((c, i) => <td key={papers[i].id} className="text-end">{!c || !c.need ? <span className="text-muted">·</span> : <Link href={url({ p: r.id ?? 'office', paper: papers[i].id })} className="inline-block min-w-[64px] rounded-lg px-1.5 py-0.5 hover:bg-gold/10" title={tx('{a} of {b} have a valid paper', { a: c.ok + c.soon + c.exempt, b: c.need })}>
                <span className={`block tabular-nums ${open(c) ? 'font-semibold text-danger' : 'text-muted'}`}>{open(c) || '0'}</span><Bar value={c.ok + c.soon + c.exempt} max={c.need} h={4} tone={open(c) ? undefined : 'ok'} />{c.soon > 0 && <span className="block text-[11px] text-gold">{tx('+{n} soon', { n: c.soon })}</span>}</Link>}</td>)}
              <td className="text-end font-semibold tabular-nums">{fmtNum(open(r.sum), 0)}</td></tr>)}
            <tr className="border-t border-border"><td className="font-semibold">{tx('Together')}</td>{col.map((c, i) => <td key={papers[i].id} className="text-end font-semibold tabular-nums">{fmtNum(open(c), 0)}</td>)}<td className="text-end font-semibold tabular-nums">{fmtNum(open(all), 0)}</td></tr>
          </tbody></table></div>
        <ul className="divide-y divide-border/60 sm:hidden">{rows.map((r) => <li key={r.id ?? 'office'} className="px-4 py-2.5 text-[13px]"><Link href={url({ p: r.id ?? 'office' })} className="flex items-baseline justify-between gap-3 font-medium"><span className="min-w-0 truncate">{name(r.id)}</span><span className="tabular-nums text-danger">{open(r.sum)}</span></Link>
          <p className="mt-1 flex flex-wrap gap-1.5">{r.cells.map((c, i) => c && open(c) > 0 && <Link key={papers[i].id} href={url({ p: r.id ?? 'office', paper: papers[i].id })} className="chip">{papers[i].name} <b className="text-danger">{open(c)}</b></Link>)}</p></li>)}</ul>
      </Section>
      <Trainings list={trainings} {...{ papers, today, name, url }} />
    </div>);
}

function Trainings({ list, papers, today, name, url }: Pick<Ctx, 'papers' | 'today' | 'name' | 'url'> & { list: Training[] }) {
  const rank = { late: 0, today: 1, planned: 2, held: 3, dropped: 4 }, rows = list.map((t) => ({ t, k: trainingState(t, today) })).sort((a, b) => rank[a.k] - rank[b.k] || (a.k === 'held' ? b.t.day.localeCompare(a.t.day) : a.t.day.localeCompare(b.t.day)));
  return (
    <Section title={tx('Trainings')} n={rows.length} sub={tx('Open ones, and those of the last 60 days')} pad={false}>
      {rows.length ? <ul className="divide-y divide-border/60">{rows.map(({ t, k }) => <li key={t.id}><Link href={url({ t: t.id })} scroll={false} className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-[13px] hover:bg-gold/5"><span className="tabular-nums">{fmtDay(t.day)}</span>
        <span className="min-w-0"><span className="block truncate font-medium">{papers.find((p) => p.id === t.paper_id)?.name ?? '—'}</span><span className="block truncate text-[12px] text-muted">{[name(t.project_id), t.place, t.trainer, tx('{n} people', { n: t.held_on ? t.people.filter((p) => p.came).length : t.people.length })].filter(Boolean).join(' · ')}</span></span>
        <Pill tone={TRAINING_TONE[k]}>{TRAINING_STATE[k]}</Pill></Link></li>)}</ul> : <Empty compact title={tx('No training is planned')} text={tx('Press a number in the table above, tick the people and choose a day.')} />}
    </Section>);
}

async function Site({ supabase, papers, trainings, today, name, url, plan, sp, site }: Ctx & { site: string }) {
  const id = site === 'office' ? null : site, paper = papers.find((p) => p.id === sp.paper) ?? null, all = sp.all === '1', people = await loadPaperPeople(supabase, id, paper?.id ?? null, !all);
  const cell = (p: PaperPerson, k: string) => p.cells.find((c) => c.paper === k), train = plan && paper?.kind === 'training';
  const list = paper ? [...people].sort((a, b) => Number(wants(cell(b, paper.id))) - Number(wants(cell(a, paper.id))) || (cell(a, paper.id)?.until ?? '').localeCompare(cell(b, paper.id)?.until ?? '')) : people, show = list.slice(0, MOST), cols = paper ? [paper, ...papers.filter((p) => p.id !== paper.id && list.some((x) => cell(x, p.id)))] : papers.filter((p) => list.some((x) => cell(x, p.id)));
  const wanted = paper ? list.filter((p) => wants(cell(p, paper.id))).length : 0, first = train ? await nextDay(supabase, addDays(today, 6)) : today; // in a week, never on a holiday
  const table = (
    <>
      <div className={`overflow-x-auto ${train ? '' : 'hidden sm:block'}`}><table className="tbl w-full"><thead><tr>{train && <th className="w-8"><span className="sr-only">{tx('Select')}</span></th>}<th className="align-bottom sm:min-w-[200px]">{tx('Name')}</th>{cols.map((p) => <th key={p.id} className="hidden min-w-[110px] !whitespace-normal align-bottom sm:table-cell">{p.id === paper?.id ? <span className="text-gold">{p.name}</span> : <Link href={url({ paper: p.id })} className="underline decoration-dotted underline-offset-2 hover:text-gold">{p.name}</Link>}</th>)}</tr></thead>
        <tbody>{show.map((p) => <tr key={p.employee_id}>{train && <td>{could(cell(p, paper!.id)) && <input type="checkbox" name="who" value={p.employee_id} defaultChecked={wants(cell(p, paper!.id))} aria-label={p.name} />}</td>}
          <td><Link href={url({ e: p.employee_id })} scroll={false} className="font-medium hover:text-gold">{p.name}</Link><span className="block text-[12px] text-muted">{[p.title, p.reg_no].filter(Boolean).join(' · ')}</span>{train && <span className="mt-0.5 block text-[12px] sm:hidden"><Cell c={cell(p, paper!.id)} /></span>}</td>{cols.map((k) => <td key={k.id} className="hidden text-[12px] sm:table-cell"><Cell c={cell(p, k.id)} focus={k.id === paper?.id} /></td>)}</tr>)}</tbody></table></div>
      {!train && <ul className="divide-y divide-border/60 sm:hidden">{show.map((p) => <li key={p.employee_id} className="px-4 py-2.5 text-[13px]"><Link href={url({ e: p.employee_id })} scroll={false} className="block font-medium">{p.name}<span className="block text-[12px] font-normal text-muted">{p.title}</span></Link>
        <div className="mt-1 space-y-0.5 text-[12px]">{p.cells.filter((c) => all || c.state !== 'ok').map((c) => <p key={c.paper} className="flex items-start justify-between gap-3"><span className="min-w-0 truncate text-muted">{papers.find((x) => x.id === c.paper)?.name}</span><Cell c={c} /></p>)}</div></li>)}</ul>}
    </>);
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2 text-[13px]"><Link href={AT} className="btn-ghost">← {tx('All sites')}</Link><b className="text-[15px]">{name(id)}</b>{paper && <Link href={url({ paper: null })} className="chip">{paper.name} ✕</Link>}
        <span className="ms-auto flex gap-2"><Link href={url({ all: all ? null : '1' })} className="btn-ghost">{all ? tx('Only people with a gap') : tx('Show everybody')}</Link></span></div>
      {!list.length ? <Empty title={paper ? tx('Everybody here who needs "{p}" has a valid one', { p: paper.name }) : tx('Everybody here has the papers the job needs')} />
        : train ? (
          <form action={saveTraining} className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]" key={`${site}-${paper!.id}-${wanted}`}>
            <input type="hidden" name="paper" value={paper!.id} /><input type="hidden" name="site" value={site} />
            <Section title={tx('Who needs a paper')} n={list.length} sub={list.length > MOST ? tx('Showing the first {n} of {total}.', { n: MOST, total: list.length }) : tx('{n} need the training and are not booked yet: they are ticked', { n: wanted })} pad={false}>{table}<div className="border-t border-border px-4 py-2.5"><Legend /></div></Section>
            <Section title={tx('Plan a training')} sub={paper!.name}><div className="space-y-3">
              <SelectAll name="who" />
              <Field label={tx('Day')} required><DateField name="day" defaultValue={first} required /></Field>
              <Field label={tx('Place')}><input name="place" maxLength={120} className="input" /></Field>
              <Field label={tx('Who gives it')}><input name="trainer" maxLength={120} className="input" /></Field>
              <Field label={tx('Places in the training')} hint={tx('Empty: as many as are ticked')}><input name="seats" inputMode="numeric" className="input" /></Field>
              <Field label={tx('Note')}><input name="note" maxLength={500} className="input" /></Field>
              <button className="btn-gold"><CalendarPlus size={14} aria-hidden /> {tx('Plan the training')}</button>
            </div></Section>
          </form>)
        : <Section title={tx('Who needs a paper')} n={list.length} sub={list.length > MOST ? tx('Showing the first {n} of {total}.', { n: MOST, total: list.length }) : paper ? undefined : tx('Press the name of a paper to plan a training for it')} pad={false}>{table}<div className="border-t border-border px-4 py-2.5"><Legend /></div></Section>}
      <Trainings list={trainings.filter((t) => t.project_id === id && (!paper || t.paper_id === paper.id))} {...{ papers, today, name, url }} />
    </div>);
}

async function TrainingPanel({ supabase, papers, today, name, url, plan, id }: Ctx & { id: string }) {
  const t = await loadTraining(supabase, id);
  if (!t) return null;
  const k = trainingState(t, today), paper = papers.find((p) => p.id === t.paper_id), who = await employeeNames(supabase, t.people.map((p) => p.employee_id)), live = k !== 'held' && k !== 'dropped', list = t.people.map((p) => ({ ...p, ...(who.get(p.employee_id) ?? { name: '—', title: null, reg_no: '' }) })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return (
    <SidePanel title={paper?.name ?? tx('Training')} sub={`${fmtDay(t.day)} · ${name(t.project_id)}`} close={url({ t: null })} actions={<Pill tone={TRAINING_TONE[k]}>{TRAINING_STATE[k]}</Pill>}>
      <div className="space-y-5">
        {!live || !plan ? <Props rows={[[tx('Place'), t.place ?? '—'], [tx('Who gives it'), t.trainer ?? '—'], [tx('Places in the training'), t.seats ?? '—'], ...(t.held_on ? [[tx('Held on'), fmtDay(t.held_on)] as [string, string]] : []), ...(t.note ? [[tx('Note'), t.note] as [string, string]] : [])]} /> : (
          <form action={saveTraining} className="grid grid-cols-2 items-start gap-3" key={`${t.id}-${t.day}`}><input type="hidden" name="id" value={t.id} />
            <Field label={tx('Day')} required><DateField name="day" defaultValue={t.day} required /></Field><Field label={tx('Places in the training')}><input name="seats" inputMode="numeric" defaultValue={numberInput(t.seats)} className="input" /></Field>
            <Field label={tx('Place')}><input name="place" maxLength={120} defaultValue={t.place ?? ''} className="input" /></Field><Field label={tx('Who gives it')}><input name="trainer" maxLength={120} defaultValue={t.trainer ?? ''} className="input" /></Field>
            <Field label={tx('Note')} wide><input name="note" maxLength={500} defaultValue={t.note ?? ''} className="input" /></Field>
            <div className="col-span-2 flex flex-wrap gap-2"><button className="btn-ghost">{tx('Save the changes')}</button><ConfirmButton formAction={dropTraining} className="btn-ghost" title={tx('Call this training off?')} message={tx('The people on the list need another day.')} confirmLabel={tx('Call it off')}>{tx('Call it off')}</ConfirmButton></div>
          </form>)}
        {live && plan && t.day <= today ? (
          <form action={holdTraining} className="space-y-3 rounded-xl border border-border bg-canvas p-4" key={`held-${t.id}`}><input type="hidden" name="id" value={t.id} />
            <p className="text-[14px] font-semibold">{tx('Who came?')}</p><p className="text-[12px] text-muted">{tx('Take the tick away from whoever was missing. The others get the new paper on their card, and a missing one stays in the table.')}</p>
            <SelectAll name="came" />
            <ul className="max-h-[340px] divide-y divide-border/60 overflow-y-auto">{list.map((p) => <li key={p.employee_id}><label className="flex min-h-[40px] items-center gap-3 py-1 text-[13px]"><input type="checkbox" name="came" value={p.employee_id} defaultChecked /><span className="min-w-0"><span className="block truncate font-medium">{p.name}</span><span className="block truncate text-[12px] text-muted">{p.title}</span></span></label></li>)}</ul>
            <div className="grid grid-cols-2 items-start gap-3"><Field label={tx('Held on')} required><DateField name="held_on" defaultValue={t.day} max={today} required /></Field><Field label={tx('Valid until')} hint={paper?.months ? tx('Usually {n} months', { n: paper.months }) : tx('Empty: for good')}><DateField name="until" defaultValue={paper?.months ? addMonths(t.day, paper.months) : ''} /></Field></div>
            <button className="btn-gold">{tx('Enter the papers')}</button>
          </form>) : (
          <Section title={k === 'held' ? tx('Who came') : tx('Who takes part')} n={list.length} pad={false}><ul className="divide-y divide-border/60">{list.map((p) => <li key={p.employee_id} className="flex items-center justify-between gap-3 px-4 py-2 text-[13px]"><Link href={`/app/hr?id=${p.employee_id}`} className="min-w-0 hover:text-gold"><span className="block truncate font-medium">{p.name}</span><span className="block truncate text-[12px] text-muted">{p.title}</span></Link>{p.came !== null && <Pill tone={p.came ? 'ok' : 'warn'}>{p.came ? tx('came') : tx('was missing')}</Pill>}</li>)}</ul></Section>)}
      </div>
    </SidePanel>);
}

async function Person({ supabase, papers, today, url, plan, id }: Ctx & { id: string }) {
  const { data: e } = await supabase.from('hr_employees').select('id, first_name, last_name, title, reg_no, project_id').eq('id', id).maybeSingle();
  if (!e) return null;
  const [mine, { data: ex }] = await Promise.all([loadPaperPeople(supabase, e.project_id, null, false), supabase.from('hr_paper_exempt').select('paper_id, why, until').eq('employee_id', id)]), p = mine.find((x) => x.employee_id === id);
  return (
    <SidePanel title={`${e.first_name} ${e.last_name}`} sub={[e.title, e.reg_no].filter(Boolean).join(' · ')} close={url({ e: null })} actions={<Link href={`/app/hr?id=${id}`} className="btn-ghost">{tx('Personnel card')}</Link>}>
      <ul className="space-y-3">{(p?.cells ?? []).map((c) => { const k = papers.find((x) => x.id === c.paper), x = (ex ?? []).find((y) => y.paper_id === c.paper); if (!k) return null; return (
        <li key={c.paper} className="rounded-xl border border-border bg-canvas p-3 text-[13px]">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-medium">{k.name}</p><p className="text-[12px] text-muted">{[c.until ? tx('until {d}', { d: fmtDay(c.until) }) : null, c.booked ? tx('training {d}', { d: fmtDay(c.booked) }) : null, c.asked ? tx('asked {d}', { d: fmtDay(c.asked) }) : null, x?.why, x?.until ? tx('exempt until {d}', { d: fmtDay(x.until) }) : null].filter(Boolean).join(' · ') || PAPER_KIND[k.kind]}</p></div><Pill tone={STATE_TONE[c.state]}>{PAPER_STATE[c.state]}</Pill></div>
          {plan && c.state === 'exempt' && <form action={saveExempt} className="mt-2"><input type="hidden" name="employee" value={id} /><input type="hidden" name="paper" value={c.paper} /><input type="hidden" name="off" value="1" /><button className="btn-ghost">{tx('The rule counts again')}</button></form>}
          {plan && could(c as any) && <details className="mt-2"><summary className="cursor-pointer text-[12px] text-gold">{tx('This person does not need it')}</summary>
            <form action={saveExempt} className="mt-2 grid grid-cols-[minmax(0,1fr)_150px] items-end gap-2" data-reset><input type="hidden" name="employee" value={id} /><input type="hidden" name="paper" value={c.paper} /><Field label={tx('Why')} required><input name="why" required minLength={3} maxLength={300} className="input" /></Field><Field label={tx('Until')}><DateField name="until" min={today} /></Field><button className="btn-ghost col-span-2 justify-self-start">{tx('Save')}</button></form></details>}
        </li>); })}</ul>
      {!p && <Empty compact title={tx('No rule asks this person for a paper')} />}
    </SidePanel>);
}

async function Rules({ supabase, change, close, edit, name }: { supabase: Client; change: boolean; close: string; edit?: string; name?: string }) {
  const [list, free] = await Promise.all([loadPapers(supabase, true), loadNoRule(supabase)]), cur = list.find((p) => p.id === edit) ?? null, from = !cur && name ? free.find((f) => f.name === name) ?? null : null, at = (o: string) => `${AT}?rules=1${o}`;
  return (
    <SidePanel title={tx('Papers and rules')} sub={tx('The name must be the same as on the personnel cards')} close={close} wide>
      <div className="space-y-5">
        <Section title={tx('Rules')} n={list.length} pad={false}>{list.length ? <ul className="divide-y divide-border/60">{list.map((p) => <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="block truncate text-[12px] text-muted">{[p.scope === 'titles' ? p.titles.join(', ') : PAPER_SCOPE[p.scope], p.months ? tx('{n} months', { n: p.months }) : tx('for good'), PAPER_KIND[p.kind]].join(' · ')}</span></span>{!p.is_active && <Pill tone="muted">{tx('Switched off')}</Pill>}{change && <Link href={at(`&edit=${p.id}`)} scroll={false} className="btn-ghost">{tx('Change')}</Link>}</li>)}</ul> : <Empty compact title={tx('No rule yet')} />}</Section>
        {free.length > 0 && <Section title={tx('On the cards, but without a rule')} n={free.length} pad={false}><ul className="divide-y divide-border/60">{free.map((f) => <li key={f.name} className="flex items-center gap-3 px-4 py-2.5 text-[13px]"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{f.name}</span><span className="block truncate text-[12px] text-muted">{[tx('{n} people', { n: f.people }), f.titles.slice(0, 3).join(', '), f.months ? tx('usually {n} months', { n: f.months }) : null].filter(Boolean).join(' · ')}</span></span>{change && <Link href={at(`&name=${encodeURIComponent(f.name)}`)} scroll={false} className="btn-ghost">{tx('Make a rule')}</Link>}</li>)}</ul></Section>}
        {change && <form action={savePaper} className="grid grid-cols-2 items-start gap-3 rounded-xl border border-border bg-canvas p-4" key={cur?.id ?? from?.name ?? 'new'} data-reset>
          {cur && <input type="hidden" name="id" value={cur.id} />}<p className="col-span-2 text-[14px] font-semibold">{cur ? tx('Change the rule') : tx('New rule')}</p>
          <Field label={tx('Name of the paper')} required wide><input name="name" required maxLength={120} defaultValue={cur?.name ?? from?.name ?? ''} className="input" /></Field>
          <Field label={tx('Who needs it')}><Select name="scope" defaultValue={cur?.scope ?? 'titles'} className="input">{Object.entries(PAPER_SCOPE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <Field label={tx('Where it comes from')}><Select name="kind" defaultValue={cur?.kind ?? 'training'} className="input">{Object.entries(PAPER_KIND).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <Field label={tx('Jobs, one per line')} hint={tx('Only for "These jobs"; written as on the card')} wide><textarea name="titles" rows={5} defaultValue={(cur?.titles ?? from?.titles ?? []).join('\n')} className="input" /></Field>
          <Field label={tx('Good for how many months')} hint={tx('Empty: for good')}><input name="months" inputMode="numeric" defaultValue={numberInput(cur?.months ?? from?.months)} className="input" /></Field>
          <Field label={tx('Start the renewal how many days before')}><input name="lead_days" inputMode="numeric" defaultValue={numberInput(cur?.lead_days ?? 60)} className="input" /></Field>
          {cur && <label className="col-span-2 flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_active" defaultChecked={cur.is_active} /> {tx('In use')}</label>}
          <div className="col-span-2 flex gap-2"><button className="btn-gold">{tx('Save the rule')}</button>{(cur || from) && <Link href={at('')} scroll={false} className="btn-ghost">{tx('New rule')}</Link>}</div>
        </form>}
      </div>
    </SidePanel>);
}
