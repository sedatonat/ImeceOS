import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Check, FileWarning } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import Reminders from '@/components/Reminders';
import { PageHead } from '@/components/Shell';
import { DetailLayout, Empty, Field, Pill, Props, Section, Select, SidePanel, Stepper, type Step } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum, pctText } from '@/lib/format';
import { dayDiff } from '@/lib/claims';
import { loadPeople, loadProjectNames } from '@/lib/claims-server';
import { daysLeft, gapOf, KIND_NAME, marksOf, nextStep, NOTE_KIND, REASON, scoreOf, STAGE_NAME, STAGE_TONE, TASK_KIND, WORK_NAME, type Tender } from '@/lib/tender';
import { loadTender, tenderRights } from '@/lib/tender-server';
import { numberInput } from '@/lib/number';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { Left, PeopleSelect, ProjectSelect } from '../../contracts/parts';
import { addNote, addUsualTasks, handOver, removeNote, removeQuestion, removeTask, saveQuestion, saveTask, submitBid, tickTask } from '../actions';
import { money, short, TenderForm } from '../parts';
import Result from './Result';
import Score from './Score';

type Task = { id: string; kind: string; title: string; due_on: string | null; owner_id: string | null; paper_id: string | null; status: 'open' | 'done' | 'not_needed'; done_on: string | null; note: string | null; sort: number; ct_papers: { title: string; expires_on: string | null } | null };
type Question = { id: string; question: string; asked_on: string | null; answer: string | null; answered_on: string | null; price_effect: boolean };
type Note = { id: string; kind: string; body: string; seen_by: string | null; seen_on: string | null };

/** The file of one tender: what to do now, the decision, the list of what must be ready, questions, and what the price rests on. */
export default async function TenderFile(props: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; task?: string; question?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase } = await requireActive();
  const today = todayIst(), at = `/app/tender/${params.id}`;
  const t = await loadTender(supabase, params.id);
  if (!t) notFound();
  const [can, people, tk, qs, ns, papers, projects] = await Promise.all([
    tenderRights(supabase), loadPeople(supabase),
    supabase.from('td_tasks').select('*, ct_papers(title, expires_on)').eq('tender_id', t.id).order('due_on', { nullsFirst: false }).order('sort').limit(500),
    supabase.from('td_questions').select('*').eq('tender_id', t.id).order('created_at').limit(500),
    supabase.from('td_notes').select('*').eq('tender_id', t.id).order('kind').order('created_at').limit(500),
    supabase.from('ct_papers').select('id, title, expires_on').order('expires_on').limit(500), loadProjectNames(supabase)]);
  const tasks = (tk.data ?? []) as Task[], questions = (qs.data ?? []) as Question[], notes = (ns.data ?? []) as Note[];
  const live = tasks.filter((x) => x.status !== 'not_needed'), done = live.filter((x) => x.status === 'done').length, openTasks = live.filter((x) => x.status === 'open');
  const lapsing = (x: Task) => !!x.ct_papers?.expires_on && !!t.due_date && x.ct_papers.expires_on < t.due_date;
  const score = scoreOf(t.scores), left = daysLeft(t.stage === 'submitted' ? t.valid_until : t.due_date, today), editing = ['lead', 'preparing'].includes(t.stage), closed = t.stage === 'lost' || t.stage === 'declined', told = closed && nextStep(t, today) === tx('Closed');
  const id = <input type="hidden" name="id" value={t.id} />;
  const asked = { id: t.id, currency: t.currency, stage: t.stage === 'won' || t.stage === 'lost' ? t.stage : null, on: t.result_on ?? today, bidders: t.bidders, rank: t.our_rank, reason: t.reason, said: t.lost_reason, winner: t.winner, price: numberInput(t.winner_amount), lesson: t.lesson };
  const past = (s: Tender['stage'][]) => s.includes(t.stage);
  const steps: Step[] = [
    { label: tx('Decision'), state: t.decision === 'open' && t.stage === 'lead' ? 'current' : t.decision === 'no_go' ? 'bad' : 'done', sub: t.decided_on ? fmtDay(t.decided_on) : undefined },
    { label: tx('Preparation'), state: past(['submitted', 'won', 'lost']) ? 'done' : t.stage === 'preparing' ? 'current' : 'todo', sub: live.length ? tx('{a} of {b} ready', { a: done, b: live.length }) : undefined },
    { label: tx('Bid'), state: past(['submitted', 'won', 'lost']) ? 'done' : 'todo', sub: t.due_date ? fmtDay(t.due_date) : undefined },
    { label: tx('Result'), state: t.stage === 'won' ? 'done' : t.stage === 'lost' ? 'bad' : t.stage === 'submitted' ? 'current' : 'todo', sub: t.result_on ? fmtDay(t.result_on) : t.opens_on ? tx('opens {d}', { d: fmtDay(t.opens_on) }) : undefined },
    { label: tx('Hand-over'), state: t.stage === 'lost' || t.stage === 'declined' ? 'skip' : t.handed_over_on ? 'done' : t.stage === 'won' ? 'current' : 'todo', sub: t.handed_over_on ? fmtDay(t.handed_over_on) : undefined },
  ];
  const project = projects.of(t.project_id), gap = gapOf(t), task = tasks.find((x) => x.id === searchParams.task), question = questions.find((x) => x.id === searchParams.question);
  const missing = [openTasks.length ? tx('{n} things on the list not ready yet', { n: openTasks.length }) : '', t.unpriced ? tx('{n} lines without a price', { n: t.unpriced }) : t.items ? '' : tx('there is no bill yet'), openTasks.some(lapsing) || t.papers_lapsing ? tx('{n} papers lapse before the bid', { n: t.papers_lapsing }) : ''].filter(Boolean);
  return (
    <div>
      <PageHead title={t.title} back={{ href: '/app/tender', label: tx('Tenders') }} status={<Pill tone={STAGE_TONE[t.stage]}>{STAGE_NAME[t.stage]}</Pill>}
        meta={<><span>{t.client}</span>{(t.place || t.country) && <span>{[t.place, t.country].filter(Boolean).join(', ')}</span>}<span>{[t.kind && KIND_NAME[t.kind], t.work_type && WORK_NAME[t.work_type]].filter(Boolean).join(' · ')}</span></>}>
        {(!!t.items || editing) && <Link href={`${at}/price`} className={t.stage === 'preparing' ? 'btn-gold' : 'btn-ghost'}>{t.items ? tx('Bill and price') : tx('Start the bill')}</Link>}
        {can.change && <Link href={`${at}?edit=1`} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}
      </PageHead>
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={steps} /></div>
      <DetailLayout main={<>
        <section className="card ink p-5">
          <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
            <div className="min-w-[240px] flex-1">
              <p className="text-[12px] text-muted">{told ? tx('Result') : tx('What to do now')}</p>
              <p className="mt-1 text-[22px] font-semibold leading-tight">{told ? (t.stage === 'lost' ? t.lost_reason || (t.reason && REASON[t.reason]) : t.decision_note) || STAGE_NAME[t.stage] : nextStep(t, today)}</p>
              {t.stage === 'preparing' && !!missing.length && <p className="mt-2 text-[13px] text-muted">{missing.join(' · ')}</p>}
              {t.stage === 'won' && !t.handed_over_on && <p className="mt-2 text-[13px] text-muted">{tx('The cost side of the bill becomes the budget of the project; the assumptions and promises go to its people.')}</p>}
              {t.stage === 'won' && project && <p className="mt-2 text-[13px]"><Link href={`/app/projects/${project.id}`} className="text-gold hover:underline">{project.job_no} · {project.name}</Link></p>}
            </div>
            {left !== null && (editing || t.stage === 'submitted') && <div className="sm:text-end"><p className={`text-[34px] font-semibold leading-none tabular-nums ${left < 0 ? 'text-danger' : left <= 7 ? 'text-warn' : ''}`}>{Math.abs(left)}</p><p className="text-[12px] text-muted">{left < 0 ? tx('days late') : t.stage === 'submitted' ? tx('days our offer still holds') : tx('days to the bid')} · {fmtDay(t.stage === 'submitted' ? t.valid_until : t.due_date)}</p></div>}
          </div>
          {can.change && t.stage === 'preparing' && (
            <details className="mt-4"><summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{tx('The bid has been given')}</summary>
              <form action={submitBid} className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-4">{id}
                <Field label={tx('Amount we offered ({c})', { c: t.currency })} required><input name="amount" required inputMode="decimal" defaultValue={numberInput(t.amount)} className="input" /></Field>
                <Field label={tx('Bid day')}><DateField name="due_date" defaultValue={t.due_date && t.due_date <= today ? t.due_date : today} /></Field>
                <Field label={tx('Our offer is valid until')}><DateField name="valid_until" defaultValue={t.valid_until ?? ''} /></Field>
                <div className="flex items-end"><button className="btn-gold w-full">{tx('Save')}</button></div></form></details>)}
          {can.change && t.stage === 'submitted' && (
            <details className="mt-4" open={left !== null && left < 0}><summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{tx('The result is known')}</summary><Result {...asked} /></details>)}
          {can.handover && t.stage === 'won' && !t.handed_over_on && (
            <form action={handOver} className="mt-4 flex flex-wrap items-end gap-2">{id}<div className="min-w-[240px]"><ProjectSelect list={projects.list} value={t.project_id} required none={tx('Choose the project')} /></div>
              {!!t.items && <label className="flex min-h-[40px] items-center gap-2 text-[13px]"><input type="checkbox" name="budget" defaultChecked />{tx('Write the bill as the budget')}</label>}
              <ConfirmButton className="btn-gold" title={tx('Hand this tender over?')} message={t.items ? tx('If you left the budget box ticked, the {n} lines of the bill are gathered by work item and written as the budget; the project must have no budget yet.', { n: t.items }) : tx('There is no bill, so only the assumptions and promises are handed over.')} confirmLabel={tx('Hand over')}>{tx('Hand over')}</ConfirmButton></form>)}
        </section>

        {(t.stage === 'lead' || t.stage === 'declined') && (
          <Section title={tx('Do we bid?')} sub={tx('Eight questions, one minute. The score only suggests; a person decides.')}><Score id={t.id} scores={t.scores} note={t.decision_note} decision={t.decision} canScore={can.change} canDecide={can.decide} /></Section>)}

        {(!closed || !!tasks.length) && <Section title={tx('What must be ready')} n={live.length} sub={t.due_date ? tx('before {d}', { d: fmtDay(t.due_date) }) : tx('Enter the bid day to give each one a date')} pad={false}
          action={can.change ? <Link href={`${at}?task=new`} scroll={false} className="text-[13px] text-gold hover:underline">{tx('Add')}</Link> : undefined}>
          {tasks.length ? <ul className="divide-y divide-border/60">{tasks.map((x) => { const l = daysLeft(x.due_on, today); return (
            <li key={x.id} className={`flex items-center gap-3 px-4 py-2 text-[13px] ${x.status === 'not_needed' ? 'opacity-50' : ''}`}>
              {can.change ? <form action={tickTask}><input type="hidden" name="task_id" value={x.id} /><input type="hidden" name="status" value={x.status === 'done' ? 'open' : 'done'} /><button aria-label={x.status === 'done' ? tx('Not ready: {t}', { t: x.title }) : tx('Ready: {t}', { t: x.title })} className={`flex h-6 w-6 items-center justify-center rounded border ${x.status === 'done' ? 'border-ok bg-ok text-white' : 'border-border hover:border-ok'}`}>{x.status === 'done' && <Check size={14} />}</button></form>
                : <span className={`flex h-6 w-6 items-center justify-center rounded border ${x.status === 'done' ? 'border-ok bg-ok text-white' : 'border-border'}`}>{x.status === 'done' && <Check size={14} />}</span>}
              <Link href={`${at}?task=${x.id}`} scroll={false} className="min-w-0 flex-1 hover:text-gold"><span className={`block ${x.status === 'done' ? 'text-muted' : 'font-medium'}`}>{x.title}</span>
                <span className="block text-[11px] text-muted">{[TASK_KIND[x.kind], x.owner_id ? people.name(x.owner_id) : tx('nobody in charge'), x.note].filter(Boolean).join(' · ')}</span>
                {x.ct_papers?.expires_on && <span className={`mt-0.5 flex items-center gap-1 text-[11px] ${lapsing(x) ? 'text-danger' : 'text-muted'}`}>{lapsing(x) && <FileWarning size={12} />}{lapsing(x) ? tx('{p} lapses on {d}, before the bid day', { p: x.ct_papers.title, d: fmtDay(x.ct_papers.expires_on) }) : tx('{p}, valid until {d}', { p: x.ct_papers.title, d: fmtDay(x.ct_papers.expires_on) })}</span>}</Link>
              {x.status === 'open' && x.due_on && (editing ? <Left days={l} /> : <span className="text-[12px] text-muted">{fmtDay(x.due_on)}</span>)}{x.status === 'done' && <span className="text-[12px] text-muted">{fmtDay(x.done_on)}</span>}
            </li>); })}</ul>
            : <Empty compact title={tx('The list is empty')} text={tx('Start with the usual papers and jobs of a bid; their days are counted back from the bid day.')} action={can.change ? <form action={addUsualTasks}>{id}<button className={t.stage === 'preparing' ? 'btn-gold' : 'btn-ghost'}>{tx('Add the usual list')}</button></form> : undefined} />}
        </Section>}

        {(!closed || !!questions.length) && <Section title={tx('Questions to the client')} n={questions.length} sub={t.questions_by ? tx('last day {d}', { d: fmtDay(t.questions_by) }) : undefined} pad={false} action={can.change ? <Link href={`${at}?question=new`} scroll={false} className="text-[13px] text-gold hover:underline">{tx('Add')}</Link> : undefined}>
          {questions.length ? <ul className="divide-y divide-border/60">{questions.map((x) => (
            <li key={x.id}><Link href={`${at}?question=${x.id}`} scroll={false} className="block px-4 py-2 text-[13px] hover:bg-gold/5"><span className="flex items-start gap-3"><span className="min-w-0 flex-1 font-medium">{x.question}</span>{x.price_effect && <Pill tone="warn">{tx('changes the price')}</Pill>}{!x.answer && <Pill tone="muted">{tx('no answer yet')}</Pill>}</span>{x.answer && <span className="mt-0.5 block text-muted">{x.answer}</span>}</Link></li>))}</ul>
            : <p className="px-4 py-3 text-[13px] text-muted">{tx('What is unclear in the documents goes here; an unanswered question becomes an assumption in the price.')}</p>}
        </Section>}

        {(!closed || !!notes.length) && <Section title={tx('What the price rests on')} n={notes.length} sub={tx('The project reads this list after the hand-over')} pad={false}>
          <ul className="divide-y divide-border/60">{notes.map((x) => (
            <li key={x.id} className="flex items-start gap-3 px-4 py-2 text-[13px]"><span className="w-32 shrink-0"><Pill tone={x.kind === 'promise' ? 'gold' : x.kind === 'risk' ? 'warn' : 'muted'} dot={false}>{NOTE_KIND[x.kind]}</Pill></span><span className="min-w-0 flex-1">{x.body}{x.seen_on && <span className="block text-[11px] text-ok">{tx('Read by {p} on {d}', { p: people.name(x.seen_by), d: fmtDay(x.seen_on) })}</span>}</span>
              {can.change && !x.seen_on && <form action={removeNote}>{id}<input type="hidden" name="row_id" value={x.id} /><button className="text-[12px] text-muted hover:text-danger">{tx('Take out')}</button></form>}</li>))}</ul>
          {can.change && <form action={addNote} className="grid grid-cols-1 gap-2 border-t border-border bg-surface-2/40 px-4 py-3 sm:grid-cols-[180px_1fr_auto]" data-reset>{id}<select name="kind" aria-label={tx('Kind')} className="input">{Object.entries(NOTE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><input name="body" required maxLength={1000} className="input" placeholder={tx('Example: the client gives power and water free of charge')} /><button className="btn-ghost">{tx('Add')}</button></form>}
        </Section>}

        <Section title={tx('Files')}><Files supabase={supabase} type="td_tender" id={t.id} back={at} can={can.change} /></Section>
      </>} rail={<>
        <Props title={tx('Dates')} rows={[...marksOf(t).map((m) => { const l = dayDiff(today, m.on); return [m.label, <span key={m.k} className="flex items-center justify-end gap-2">{l >= 0 && l <= 30 && isLive(t) && <Left days={l} />}{fmtDay(m.on)}</span>] as [React.ReactNode, React.ReactNode]; }), [tx('Work would start on'), t.starts_on ? fmtDay(t.starts_on) : '—'], [tx('Length of the job'), t.duration_days ? tx('{n} days', { n: t.duration_days }) : '—']]} />
        <Props title={tx('Money')} rows={[[t.stage === 'lead' || t.stage === 'preparing' ? tx('Expected amount') : tx('Our offer'), money(t.amount, t.currency)], [tx('Bid bond'), money(t.bond_amount, t.bond_amount ? t.currency : undefined)], ...(t.direct ? [[tx('Our direct cost'), short(t.direct, t.currency)] as [React.ReactNode, React.ReactNode]] : []), [tx('Chance of winning'), pctText(t.probability)]]} />
        <Props title={tx('Who does what')} rows={[[tx('In charge of the bid'), people.name(t.lead_id)], [tx('Contact person'), t.contact ?? '—'], ...(t.decided_by ? [[t.decision === 'go' ? tx('Decided to bid') : tx('Decided not to bid'), people.name(t.decided_by)] as [React.ReactNode, React.ReactNode]] : [])]} />
        {score.value !== null && t.stage !== 'lead' && t.stage !== 'declined' && <Props title={tx('Score at the decision')} rows={[[tx('Score'), `${score.value} / 100`]]} />}
        {(t.stage === 'won' || t.stage === 'lost') && (
          <div className="card p-4"><p className="mb-2 text-[13px] font-semibold">{tx('Result')}</p>
            <dl className="space-y-1.5 text-[13px]">{([[tx('Bidders'), t.bidders ?? '—'], [tx('Our place'), t.our_rank ? tx('{a} of {b}', { a: t.our_rank, b: t.bidders ?? '?' }) : '—'], ...(t.stage === 'lost' ? [[tx('Reason'), t.reason ? REASON[t.reason] : '—'], [tx('Winner'), t.winner ?? '—'], [tx('Their price'), t.winner_amount ? `${short(t.winner_amount, t.currency)}${gap !== null ? ` · ${tx('we were {n}% above', { n: fmtNum(gap, 1) })}` : ''}` : '—']] : [])] as [string, React.ReactNode][]).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-end">{v}</dd></div>)}</dl>
            {t.lesson && <p className="mt-3 border-t border-border pt-3 text-[13px]">{t.lesson}</p>}
            {can.change && <details className="mt-3" open={!t.lesson && t.stage === 'lost'}><summary className="cursor-pointer text-[12px] text-muted hover:text-ink">{tx('Correct the result')}</summary><Result {...asked} narrow /></details>}
          </div>)}
        <Reminders type="tender" id={t.id} />
      </>} />

      {searchParams.edit && can.change && <SidePanel title={tx('Edit the tender')} sub={t.title} close={at}><TenderForm t={t} people={people.list} /></SidePanel>}
      {(task || searchParams.task === 'new') && can.change && (
        <SidePanel title={task ? task.title : tx('Something that must be ready')} close={at} actions={task ? <form action={removeTask}>{id}<input type="hidden" name="row_id" value={task.id} /><ConfirmButton className="btn-ghost text-danger" title={tx('Take this out of the list?')} message={task.title}>{tx('Take out')}</ConfirmButton></form> : undefined}>
          <form action={saveTask} className="grid grid-cols-1 gap-3 sm:grid-cols-2" key={task?.id ?? 'new'}>{id}{task && <input type="hidden" name="task_id" value={task.id} />}
            <Field label={tx('What')} wide required><input name="title" required maxLength={200} defaultValue={task?.title} className="input" /></Field>
            <Field label={tx('Kind')}><Select name="kind" defaultValue={task?.kind ?? 'paper'} className="input">{Object.entries(TASK_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label={tx('Ready by')}><DateField name="due_on" defaultValue={task?.due_on ?? ''} /></Field>
            <Field label={tx('In charge')}><PeopleSelect name="owner_id" list={people.list} value={task?.owner_id} /></Field>
            <Field label={tx('State')}><Select name="status" defaultValue={task?.status ?? 'open'} className="input"><option value="open">{tx('Not ready')}</option><option value="done">{tx('Ready')}</option><option value="not_needed">{tx('This tender does not ask for it')}</option></Select></Field>
            <Field label={tx('Which of our papers')} hint={tx('If it lapses before the bid day, you are warned.')} wide><Select name="paper_id" defaultValue={task?.paper_id ?? ''} className="input"><option value="">—</option>{(papers.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}{p.expires_on ? ` · ${fmtDay(p.expires_on)}` : ''}</option>)}</Select></Field>
            <Field label={tx('Note')} wide><textarea name="note" rows={3} maxLength={1000} defaultValue={task?.note ?? ''} className="input" /></Field>
            <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
        </SidePanel>)}
      {(question || searchParams.question === 'new') && can.change && (
        <SidePanel title={tx('Question to the client')} close={at} actions={question ? <form action={removeQuestion}>{id}<input type="hidden" name="row_id" value={question.id} /><ConfirmButton className="btn-ghost text-danger" title={tx('Take this out of the list?')} message={question.question}>{tx('Take out')}</ConfirmButton></form> : undefined}>
          <form action={saveQuestion} className="grid grid-cols-1 gap-3 sm:grid-cols-2" key={question?.id ?? 'new'}>{id}{question && <input type="hidden" name="question_id" value={question.id} />}
            <Field label={tx('Question')} wide required><textarea name="question" rows={3} required maxLength={2000} defaultValue={question?.question} className="input" /></Field>
            <Field label={tx('Asked on')}><DateField name="asked_on" defaultValue={question?.asked_on ?? today} /></Field>
            <Field label={tx('Answered on')}><DateField name="answered_on" defaultValue={question?.answered_on ?? ''} /></Field>
            <Field label={tx('Their answer')} wide><textarea name="answer" rows={3} maxLength={2000} defaultValue={question?.answer ?? ''} className="input" /></Field>
            <label className="flex items-center gap-2 text-[13px] sm:col-span-2"><input type="checkbox" name="price_effect" defaultChecked={question?.price_effect} />{tx('The answer changes our price')}</label>
            <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
        </SidePanel>)}
    </div>
  );
}
const isLive = (t: Tender) => ['lead', 'preparing', 'submitted'].includes(t.stage);
