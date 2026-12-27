import Link from 'next/link';
import { Check } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Empty, Field, Pill, Props, Section, Select, SidePanel, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { isLate, KIND_NAME, kindsOf, monday, SSTATE_NAME, SSTATE_TONE, stepDay, stepState, usualSteps, WITNESS, type Cell, type Kind, type Step } from '@/lib/completions';
import { loadBoard, loadProjects, loadSteps, loadVendors } from '@/lib/completions-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PeopleSelect, ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { addSteps, removeStep, saveStep, stepResult } from '../actions';
import { DayLeft, kindOptions, SystemSelect } from '../parts';
import { only } from '@/lib/only';

type SP = { p?: string; sys?: string; t?: string; w?: string; id?: string; mine?: string; add?: string; k?: string; edit?: string };
type Box = { key: string; text: string; title: string; href: string; look: string; day: string };
const WEEKS = 12, FIT = 8;
const LOOK = { done: 'border-ok/50 bg-ok/15 text-ok', late: 'border-danger/60 bg-danger/15 text-danger', again: 'border-warn/60 bg-warn/15 text-warn', plan: 'border-border bg-surface-2 text-ink' };

/** Commissioning week by week: every step and every certificate is a box in its week, so a heavy week and a slipped day are seen at once. */
export default async function Weeks(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive();
  const today = todayIst(), projects = await loadProjects(supabase), cur = projects.of(sp.p);
  const [board, every, people, vendors, rights] = await Promise.all([loadBoard(supabase, cur?.id), loadSteps(supabase, cur?.id), loadPeople(supabase), loadVendors(supabase), loadRights(supabase, 'completions')]);
  const plan = rights.has('completions.plan.change'), can = plan || rights.has('completions.steps.result'), sys = new Map(board.systems.map((s) => [s.id, s])), live = new Set(cur ? [cur.id] : projects.live.map((p) => p.id));
  const steps = every.filter((s) => live.has(s.project_id) && (!sp.sys || s.system_id === sp.sys) && (!sp.mine || s.owner_id === user.id)).sort((a, b) => stepDay(a).localeCompare(stepDay(b)) || a.sort - b.sort);
  const certs = board.cells.filter((c) => c.planned && live.has(c.sys.project_id) && (!sp.sys || c.sys.id === sp.sys) && (!sp.mine || c.owner === user.id));
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: sp.p, sys: sp.sys, t: sp.t, w: sp.w, mine: sp.mine, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/completions/weeks${x.size ? `?${x}` : ''}`; };
  const job = (id: string) => projects.of(id)?.job_no ?? '', first = addDays(monday(today), -14), weeks = Array.from({ length: WEEKS }, (_, i) => addDays(first, i * 7)), end = addDays(first, WEEKS * 7);
  const stepBox = (s: Step): Box => ({ key: s.id, day: stepDay(s), text: s.title, title: `${s.title} · ${sys.get(s.system_id)?.name ?? ''} · ${cur ? '' : `${job(s.project_id)} · `}${SSTATE_NAME[stepState(s, today)]}`, href: url({ id: s.id }), look: LOOK[stepState(s, today)] });
  const certBox = (c: Cell): Box => ({ key: `${c.sys.id}${c.kind}`, day: c.state === 'signed' ? c.cert?.signed_on ?? c.planned! : c.planned!, text: `${c.kind} ${cur ? c.sys.code : job(c.sys.project_id)}`, title: `${KIND_NAME[c.kind]} · ${c.sys.name}`, href: `/app/completions?p=${c.sys.project_id}&s=${c.sys.id}&k=${c.kind}`, look: c.state === 'signed' ? 'border-ok bg-ok/30 font-semibold text-ok' : isLate(c, today) ? 'border-danger bg-danger/25 font-semibold text-danger' : 'border-ink/70 bg-ink/10 font-semibold text-ink' });
  const boxes = [...certs.map(certBox), ...steps.map(stepBox)], inWeek = (w: string) => boxes.filter((b) => b.day >= w && b.day < addDays(w, 7)), before = boxes.filter((b) => b.day < first && /danger/.test(b.look));
  const now = monday(today), open = steps.filter((s) => s.result !== 'pass');
  const TABS = [{ k: 'late', l: tx('Late'), tone: 'danger' as const, xs: open.filter((s) => s.planned_on < today) }, { k: 'week', l: tx('This week'), tone: 'gold' as const, xs: open.filter((s) => s.planned_on >= today && s.planned_on < addDays(now, 7)) }, { k: 'next', l: tx('Next 4 weeks'), xs: open.filter((s) => s.planned_on >= addDays(now, 7) && s.planned_on < addDays(now, 35)) }, { k: 'later', l: tx('Later'), xs: open.filter((s) => s.planned_on >= addDays(now, 35)) }, { k: 'done', l: SSTATE_NAME.done, xs: steps.filter((s) => s.result === 'pass').reverse() }];
  const tab = sp.w ? null : TABS.find((t) => t.k === sp.t) ?? TABS.find((t) => t.xs.length) ?? TABS[1], list = sp.w ? steps.filter((s) => stepDay(s) >= sp.w! && stepDay(s) < addDays(sp.w!, 7)) : tab!.xs;
  const sel = every.find((s) => s.id === sp.id), selState = sel ? stepState(sel, today) : 'plan', selSys = sel ? sys.get(sel.system_id) : undefined;
  const addTo = sp.add && sp.add !== '1' ? sys.get(sp.add) : undefined, target = (k: string) => board.cells.find((c) => c.sys.id === addTo?.id && c.kind === k)?.planned, has = new Set(every.filter((s) => s.system_id === addTo?.id).map((s) => s.title));
  const usual = addTo ? usualSteps(addTo).map((u, i) => { const t = target(u.stage), d = t ? addDays(t, -u.before) : addDays(today, 21 - u.before); return { ...u, i, day: d < today ? addDays(today, 7) : d }; }).filter((u) => !has.has(u.title)) : [];
  return (
    <div>
      <PageTitle title={tx('Week plan of commissioning')} sub={tx('Tests, first runs and signatures, each in its week')}>
        <ProjectPick list={projects.live} cur={cur?.id} keep={{ mine: sp.mine }} />
        <Link href={url({ mine: sp.mine ? undefined : '1', id: undefined })} className="btn-ghost">{sp.mine ? tx('Everybody') : tx('Only mine')}</Link>
        {plan && <Link href={url({ add: '1', id: undefined })} scroll={false} className="btn-gold">{tx('Add steps')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <Section title={tx('Weeks')} sub={sp.sys ? tx('Only {s}', { s: sys.get(sp.sys)?.name ?? '' }) : tx('Dark frame: a certificate. Click a week to see its steps below.')} action={sp.sys ? <Link href={url({ sys: undefined })} className="text-[12px] text-gold hover:underline">{tx('Show all systems')}</Link> : undefined}>
          {boxes.length ? <div className="overflow-x-auto pb-1" tabIndex={0} role="region" aria-label={tx('Weeks')}>
            <div className="grid items-end gap-1.5" style={{ gridTemplateColumns: `${before.length ? '104px ' : ''}repeat(${WEEKS}, minmax(82px, 1fr))` }}>
              {before.length > 0 && <Column head={tx('Before')} sub={tx('{n} late', { n: before.length })} xs={before} href={url({ t: 'late', w: undefined, id: undefined })} bad />}
              {weeks.map((w) => { const xs = inWeek(w); return <Column key={w} head={fmtDay(w).slice(0, 5)} sub={w === now ? tx('this week') : xs.length ? String(xs.length) : '·'} xs={xs} now={w === now} on={sp.w === w} href={url({ w: sp.w === w ? undefined : w, id: undefined })} />; })}
            </div>
            {boxes.some((b) => b.day >= end) && <p className="mt-2 text-[12px] text-muted">{tx('{n} more after these weeks', { n: boxes.filter((b) => b.day >= end).length })}</p>}
          </div> : <Empty compact title={tx('Nothing is planned yet')} text={tx('Choose a system; the steps that are usual for it are offered with their days.')} action={plan && <Link href={url({ add: '1' })} scroll={false} className="btn-gold">{tx('Add steps')}</Link>} />}
        </Section>

        {steps.length > 0 && <section className="card overflow-hidden">
          <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.xs.length ? t.tone : undefined }))} cur={tab?.k ?? ''} href={(k) => url({ t: k, w: undefined, id: undefined })} />
          {sp.w && <p className="border-b border-border/60 px-4 py-2 text-[13px] text-muted">{tx('Week of {d}', { d: fmtDay(sp.w) })}</p>}
          {list.length ? <ul className="divide-y divide-border/60">{list.map((s) => { const st = stepState(s, today); return (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <Link href={url({ t: tab?.k, id: s.id })} scroll={false} className="min-w-0 flex-1 basis-64 hover:text-gold"><span className="block text-[14px] font-medium">{s.title}</span><span className="block text-[12px] text-muted">{!cur && <>{job(s.project_id)} · </>}{sys.get(s.system_id)?.name} · {tx('before {k}', { k: s.stage })}{s.vendor_id && <> · {vendors.name(s.vendor_id)}</>}</span></Link>
              <span className="text-[13px]">{st === 'done' ? <span className="text-muted">{fmtDay(s.done_on)}</span> : <DayLeft day={s.planned_on} today={today} />}{s.tries > 0 && <span className="block text-[12px] text-warn">{tx('failed {n} times', { n: s.tries })}</span>}</span>
              {st === 'done' ? <Pill tone="ok">{SSTATE_NAME.done}</Pill> : can && <span className="flex items-center gap-2"><form action={stepResult}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="result" value="pass" /><input type="hidden" name="back" value={url({ t: tab?.k })} /><button className="btn-ghost"><Check size={14} />{tx('Passed')}</button></form><Link href={url({ t: tab?.k, id: s.id, k: 'fail' })} scroll={false} className="text-[13px] text-muted hover:text-danger">{tx('Failed')}</Link></span>}
            </li>); })}</ul> : <Empty compact title={tx('Nothing here')} />}
        </section>}
      </div>

      {sel && !sp.edit && (
        <SidePanel title={sel.title} sub={<>{projects.of(sel.project_id)?.name} · {selSys?.name}</>} close={url({ t: sp.t })} actions={plan ? <Link href={url({ id: sel.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link> : undefined}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2"><Pill tone={SSTATE_TONE[selState]}>{SSTATE_NAME[selState]}</Pill>{selState !== 'done' && <DayLeft day={sel.planned_on} today={today} />}</div>
            <Props rows={[[tx('Needed for'), <Link key="k" href={`/app/completions?p=${sel.project_id}&s=${sel.system_id}&k=${sel.stage}`} className="text-gold hover:underline">{KIND_NAME[sel.stage]}</Link>], [tx('Passed on'), sel.done_on ? fmtDay(sel.done_on) : false], [tx('First planned day'), sel.first_on !== sel.planned_on ? tx('{d}, {n} days moved', { d: fmtDay(sel.first_on), n: dayDiff(sel.first_on, sel.planned_on) }) : false], [tx('Who must be there'), WITNESS[sel.witness]], [tx('Firm'), vendors.name(sel.vendor_id) ?? false], [tx('In charge'), sel.owner_id ? people.name(sel.owner_id) : false]]} />
            {sel.note && <p className="whitespace-pre-line rounded-lg bg-surface-2 p-3 text-[13px]">{sel.note}</p>}
            {can && selState !== 'done' && <>
              <details open={sp.k !== 'fail'} className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-[14px] font-medium">{tx('It passed')}</summary>
                <form action={stepResult} className="mt-3 grid grid-cols-1 gap-3"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="result" value="pass" /><input type="hidden" name="back" value={url({ t: sp.t, id: sel.id })} />
                  <Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field><Field label={tx('Values or remark')}><input name="note" maxLength={1000} className="input" /></Field><button className={sp.k === 'fail' ? 'btn-ghost' : 'btn-gold'}>{tx('Save')}</button></form></details>
              <details open={sp.k === 'fail'} className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-[14px] font-medium">{tx('It failed')}</summary>
                <form action={stepResult} className="mt-3 grid grid-cols-1 gap-3"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="result" value="fail" /><input type="hidden" name="back" value={url({ t: sp.t, id: sel.id })} />
                  <Field label={tx('Why')} required><textarea name="note" rows={2} required maxLength={800} className="input" /></Field><Field label={tx('Next try')} required><DateField name="next" required /></Field><button className={sp.k === 'fail' ? 'btn-gold' : 'btn-ghost'}>{tx('Save')}</button></form></details></>}
            {can && selState === 'done' && <form action={stepResult}><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="result" value="undo" /><input type="hidden" name="back" value={url({ t: sp.t, id: sel.id })} /><button className="text-[13px] text-muted hover:text-ink">{tx('Take the result back')}</button></form>}
            <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Report and photos')}</p><Files supabase={supabase} type="cm_step" id={sel.id} back={url({ t: sp.t, id: sel.id })} can={rights.has('completions.steps.result')} /></div>
          </div>
        </SidePanel>)}

      {sel && sp.edit && plan && (
        <SidePanel title={tx('Edit the step')} sub={selSys?.name} close={url({ id: sel.id })} actions={<form action={removeStep}><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="back" value={url({ id: undefined })} /><ConfirmButton className="btn-ghost text-danger" title={tx('Delete this step?')} message={sel.title}>{tx('Delete')}</ConfirmButton></form>}>
          <form action={saveStep} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="back" value={url({ id: sel.id })} />
            <Field label={tx('Step')} wide required><input name="title" required maxLength={200} defaultValue={sel.title} className="input" /></Field>
            <Field label={tx('Day')} required><DateField name="planned_on" required defaultValue={sel.planned_on} /></Field>
            <Field label={tx('Needed for')} required><Select name="stage" defaultValue={sel.stage} className="input">{kindOptions(selSys ? kindsOf(selSys.kind) : undefined)}</Select></Field>
            <Field label={tx('Who must be there')}><Witness value={sel.witness} /></Field>
            <Field label={tx('In charge')}><PeopleSelect name="owner_id" list={people.list} value={sel.owner_id} /></Field>
            <Field label={tx('Firm')} wide><PeopleSelect name="vendor_id" list={vendors.list} value={sel.vendor_id} /></Field>
            <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
        </SidePanel>)}

      {sp.add && plan && (
        <SidePanel wide title={tx('Add steps')} sub={addTo ? <>{projects.of(addTo.project_id)?.name} · {addTo.name}</> : tx('First the system, then what has to be tried.')} close={url({ add: undefined, k: undefined })}>
          <form className="flex flex-wrap items-end gap-2" data-nodraft>{sp.mine && <input type="hidden" name="mine" value="1" />}
            {cur ? <><input type="hidden" name="p" value={cur.id} /><label className="block min-w-0 flex-1 basis-60"><span className="label">{tx('System')}</span><SystemSelect name="add" list={board.systems} value={addTo?.id} required /></label></>
              : <><input type="hidden" name="add" value="1" /><label className="block min-w-0 flex-1 basis-60"><span className="label">{tx('Project')}</span><select name="p" required defaultValue={only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></label></>}
            <button className={addTo ? 'btn-ghost' : 'btn-gold'}>{tx('Next')}</button></form>
          {addTo && <form action={addSteps} className="mt-5 grid grid-cols-1 gap-4"><input type="hidden" name="system_id" value={addTo.id} /><input type="hidden" name="project_id" value={addTo.project_id} /><input type="hidden" name="back" value={url({ add: undefined, k: undefined, p: addTo.project_id })} />
            {usual.length > 0 && <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Usual for this system')}</p><ul className="divide-y divide-border/60">{usual.map((u) => (
              <li key={u.i} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[auto_minmax(0,1fr)_150px]"><input id={`u${u.i}`} type="checkbox" name="pick" value={u.i} defaultChecked={!sp.k || sp.k === u.stage} className="h-4 w-4" />
                <label htmlFor={`u${u.i}`} className="min-w-0 text-[14px]">{u.title}<span className="block text-[12px] text-muted">{tx('before {k}', { k: u.stage })}{u.witness && <> · {tx('with {w}', { w: WITNESS[u.witness] })}</>}</span></label>
                <span className="col-start-2 sm:col-start-3"><DateField name={`day_${u.i}`} defaultValue={u.day} aria-label={u.title} /></span>
                <input type="hidden" name={`title_${u.i}`} value={u.title} /><input type="hidden" name={`stage_${u.i}`} value={u.stage} /><input type="hidden" name={`witness_${u.i}`} value={u.witness ?? 'none'} /></li>))}</ul></div>}
            <details open={!usual.length} className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-[14px] font-medium">{tx('Another step')}</summary><div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={tx('Step')} wide><input name="title" maxLength={200} className="input" /></Field><Field label={tx('Day')}><DateField name="planned_on" /></Field><Field label={tx('Needed for')}><select name="stage" defaultValue={sp.k ?? kindsOf(addTo.kind)[0]} className="input">{kindOptions(kindsOf(addTo.kind) as Kind[])}</select></Field><Field label={tx('Who must be there')}><Witness /></Field></div></details>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label={tx('Firm')}><PeopleSelect name="vendor_id" list={vendors.list} /></Field><Field label={tx('In charge')}><PeopleSelect name="owner_id" list={people.list} value={user.id} /></Field></div>
            <button className="btn-gold">{tx('Put them in the plan')}</button></form>}
        </SidePanel>)}
    </div>
  );
}

const Witness = ({ value }: { value?: Step['witness'] }) => <select name="witness" defaultValue={value ?? 'none'} className="input">{(Object.keys(WITNESS) as Step['witness'][]).map((w) => <option key={w} value={w}>{WITNESS[w]}</option>)}</select>;

/** One week: its boxes stand on the date line like houses on a street. */
function Column({ head, sub, xs, href, now, on, bad }: { head: string; sub: string; xs: Box[]; href: string; now?: boolean; on?: boolean; bad?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col">
      <ul className="flex flex-col gap-1">{xs.length > FIT && <li className="text-center text-[11px] text-muted">+{xs.length - FIT}</li>}{xs.slice(0, FIT).map((b) => <li key={b.key}><Link href={b.href} scroll={false} title={b.title} className={`block truncate rounded-md border px-1.5 py-1 text-[11px] leading-[18px] transition hover:-translate-y-0.5 ${b.look}`}>{b.text}</Link></li>)}</ul>
      <Link href={href} scroll={false} aria-current={on ? 'true' : undefined} className={`mt-1.5 block border-t-2 pt-1 text-center text-[12px] tabular-nums hover:text-gold ${now ? 'border-gold font-semibold' : bad ? 'border-danger text-danger' : 'border-border text-muted'} ${on ? 'text-gold underline' : ''}`}>{head}<span className="block text-[11px] font-normal">{sub}</span></Link>
    </div>);
}
