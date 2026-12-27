import Link from 'next/link';
import { Building2, CalendarClock, ListTodo, Stamp } from 'lucide-react';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { Bar, Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, Timeline } from '@/components/ui';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fmtDay } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { chainOf, MOVE_NAME, PSTATE_NAME, PSTATE_TONE, TEMPLATE_NAME, toDo, type Chain, type Permit, type PermitSet, type Step, type Template } from '@/lib/permits';
import { loadMoves, loadPermits, loadSets } from '@/lib/permits-server';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { PeopleSelect, ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { dropPermit, dropSet, savePermit, saveSet, stepPermit } from './actions';
import { only } from '@/lib/only';

type SP = { p?: string; set?: string; id?: string; new?: string; edit?: string; add?: string };

/** Which paper holds up the occupancy permit, and what can be asked for today? */
export default async function Occupancy(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive(), today = todayIst(), [sets, papers, projects, people, rights] = await Promise.all([loadSets(supabase, sp.p), loadPermits(supabase), loadProjects(supabase), loadPeople(supabase), loadRights(supabase, 'completions')]);
  const can = rights.has('completions.permits.change'), url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/completions/occupancy${q ? `?${q}` : ''}`; };
  const all = sets.map((s) => ({ s, c: chainOf(papers.get(s.id) ?? [], today, s.target_on) })), open = all.filter((x) => !x.c.done), late = open.filter((x) => (x.c.late ?? 0) > 0), tasks = open.flatMap((x) => toDo(x.c).map((t) => ({ t, s: x.s }))), over = tasks.filter((x) => x.t.state === 'over'), n = all.reduce((a, x) => a + x.c.steps.length, 0), got = all.reduce((a, x) => a + x.c.got, 0);
  const cur = all.find((x) => x.s.id === sp.set) ?? (sp.set && sp.p ? await (async () => { const s = (await loadSets(supabase)).find((x) => x.id === sp.set); return s && { s, c: chainOf(papers.get(s.id) ?? [], today, s.target_on) }; })() : undefined) ?? (all.length === 1 ? all[0] : undefined), sel = cur?.c.steps.find((x) => x.p.id === sp.id), sites = [...new Set(sets.map((s) => s.project_id))];
  const Ends = ({ s, c }: { s: PermitSet; c: Chain }) => c.done ? <Pill tone="ok">{tx('the permit is there')}</Pill> : c.late === null ? <Pill>{tx('no target day')}</Pill> : c.late > 0 ? <Pill tone="danger">{tx('{n} days after the target', { n: c.late })}</Pill> : <Pill tone="ok">{c.late === 0 ? tx('on the target day') : tx('{n} days before the target', { n: -c.late })}</Pill>;
  return (
    <div>
      <PageTitle title={tx('Papers before the occupancy permit')} sub={tx('Each office waits for the paper of another. The page counts which one decides the day.')}>
        {(sites.length > 1 || sp.p) && <ProjectPick list={projects.list.filter((p) => sites.includes(p.id) || p.id === sp.p)} cur={sp.p} />}
        {can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Start a list')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!sets.length ? <div className="card"><Empty icon={Building2} title={tx('No list yet')} text={tx('Start a list for a building: the usual papers, their offices and their order are filled in, and you change what is different.')} action={can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Start a list')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Permits after their target day')} value={late.length} icon={CalendarClock} tone={late.length ? 'danger' : 'ok'} sub={tx('of {n} that are still open', { n: open.length })} />
            <Stat label={PSTATE_NAME.now} value={tasks.filter((x) => x.t.state === 'now').length} icon={ListTodo} tone={tasks.some((x) => x.t.state === 'now') ? 'gold' : undefined} sub={tasks.some((x) => x.t.state === 'now') ? tx('nothing stands before them') : tx('no paper is left to ask for now')} />
            <Stat label={tx('Longer at the office than usual')} value={over.length} icon={Stamp} tone={over.length ? 'warn' : 'ok'} sub={over.length ? tx('longest: {n} days over', { n: Math.max(...over.map((x) => x.t.over)) }) : tx('every office keeps its usual time')} />
            <Stat label={tx('Papers that are there')} value={got} icon={Building2} tone="ok" bar={{ v: got, max: Math.max(1, n) }} sub={tx('of {n} papers', { n })} />
          </StatGrid>
          {all.length > 1 && <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">{all.map(({ s, c }) => (
            <Link key={s.id} href={url({ set: s.id })} className={`card block space-y-3 p-4 ${cur?.s.id === s.id ? 'ring-2 ring-gold' : ''}`}>
              <span className="flex items-start justify-between gap-3"><span className="min-w-0"><span className="block text-[15px] font-semibold">{s.title}</span><span className="block text-[12px] text-muted">{projects.of(s.project_id)?.name}</span></span><Ends s={s} c={c} /></span>
              <Bar value={c.got} max={Math.max(1, c.steps.length)} tone="ok" h={8} />
              <span className="block text-[13px]">{c.done ? tx('All {n} papers are there.', { n: c.steps.length }) : c.steps.length ? <>{tx('{a} of {b} papers are there.', { a: c.got, b: c.steps.length })} {c.ends && tx('The last one can be there on {d}.', { d: fmtDay(c.ends) })}</> : tx('No paper on the list yet')}</span>
              {c.key && <span className="block text-[12px] text-muted">{tx('Now the day hangs on: {t}', { t: c.key.p.title })}</span>}
            </Link>))}</div>}
          {cur ? <List x={cur} /> : tasks.length > 0 && <Section title={tx('What can be moved today')} sub={tx('First what decides the day of a permit')} pad={false}><ul className="divide-y divide-border/60">{tasks.sort((a, b) => (a.t.decides ? 0 : 1) - (b.t.decides ? 0 : 1) || b.t.over - a.t.over).slice(0, 20).map(({ t, s }) => <li key={t.p.id}><Link href={url({ set: s.id, id: t.p.id })} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-[13px] hover:text-gold"><span className="min-w-0"><span className="block text-[14px] font-medium">{t.p.title}</span><span className="block text-[12px] text-muted">{[projects.of(s.project_id)?.job_no, s.title, t.p.office].filter(Boolean).join(' · ')}</span></span><span className="flex flex-wrap items-center gap-2">{t.decides && <Pill tone="danger">{tx('decides the day')}</Pill>}<Pill tone={PSTATE_TONE[t.state]}>{t.state === 'over' ? tx('{n} days over the usual time', { n: t.over }) : PSTATE_NAME[t.state]}</Pill></span></Link></li>)}</ul></Section>}
        </>}
      </div>
      {can && sp.new ? <SetForm /> : cur && can && sp.edit === 'set' ? <SetForm s={cur.s} c={cur.c} /> : cur && can && sp.add ? <PaperForm s={cur.s} c={cur.c} /> : cur && sel ? (sp.edit && can ? <PaperForm s={cur.s} c={cur.c} x={sel.p} /> : <Panel x={sel} s={cur.s} c={cur.c} />) : null}
    </div>);

  function List({ x: { s, c } }: { x: { s: PermitSet; c: Chain } }) {
    const levels = [...new Set(c.steps.map((x) => x.level))].sort((a, b) => a - b);
    const says = c.done ? tx('The last paper came on {d}.', { d: fmtDay(c.ends) }) : !c.ends ? tx('No paper on the list yet') : [tx('If every office keeps its usual time, the last paper is there on {d}.', { d: fmtDay(c.ends) }), c.late !== null ? (c.late > 0 ? tx('That is {n} days after the target of {d}.', { n: c.late, d: fmtDay(s.target_on) }) : tx('The target is {d}.', { d: fmtDay(s.target_on) })) : ''].filter(Boolean).join(' ');
    return (
      <Section title={s.title} sub={projects.of(s.project_id)?.name} action={<span className="flex flex-wrap items-center gap-2"><Ends s={s} c={c} />{can && <><Link href={url({ set: s.id, edit: 'set' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link><Link href={url({ set: s.id, add: '1' })} scroll={false} className="btn-ghost">{tx('Add a paper')}</Link></>}</span>}>
        <div className="space-y-4">
          <p className={`text-[14px] ${(c.late ?? 0) > 0 ? 'font-medium text-danger' : ''}`}>{says}{c.key && <span className="font-normal text-ink"> {tx('Now the day hangs on: {t}', { t: c.key.p.title })}.</span>}</p>
          <div className="overflow-x-auto pb-2"><div className="grid grid-cols-1 gap-4 sm:auto-cols-[minmax(220px,1fr)] sm:grid-flow-col sm:grid-cols-none">{levels.map((l, i) => (
            <div key={l} className="min-w-0"><p className="mb-2 text-[12px] font-semibold text-muted">{i === 0 ? tx('Can be asked for at any time') : i === levels.length - 1 ? tx('At the end') : tx('After that')}</p><ul className="space-y-2">{c.steps.filter((x) => x.level === l).map((x) => (
              <li key={x.p.id}><Link href={url({ set: s.id, id: x.p.id })} scroll={false} className={`block rounded-xl border px-3 py-2.5 hover:border-gold ${x.decides ? 'border-danger/60 bg-danger/5' : 'border-border'} ${sel?.p.id === x.p.id ? 'ring-2 ring-gold' : ''} ${x.state === 'got' ? 'opacity-75' : ''}`}>
                <span className="block text-[13px] font-medium">{x.p.title}</span><span className="block text-[12px] text-muted">{x.p.office}</span>
                <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1"><Pill tone={PSTATE_TONE[x.state]}>{x.state === 'over' ? tx('{n} days over the usual time', { n: x.over }) : PSTATE_NAME[x.state]}</Pill><span className="text-[12px] tabular-nums text-muted">{x.state === 'got' ? fmtDay(x.to) : tx('expected {d}', { d: fmtDay(x.to) })}</span></span>
              </Link></li>))}</ul></div>))}</div></div>
          {c.key && <p className="text-[12px] text-muted">{tx('Red frame: one day more here is one day more for the permit.')}</p>}
        </div>
      </Section>);
  }

  function SetForm({ s, c }: { s?: PermitSet; c?: Chain }) {
    return (
      <SidePanel title={s ? tx('Edit the list') : tx('Start a list')} sub={s?.title ?? tx('One list for each building or part with a permit of its own')} close={s ? url({ set: s.id }) : url({})}>
        <form action={saveSet} className="space-y-3">{s ? <input type="hidden" name="id" value={s.id} /> : <Field label={tx('Project')} required><select name="project_id" required defaultValue={sp.p ?? only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>}
          <Field label={tx('Building or part')} required><input name="title" required maxLength={120} defaultValue={s?.title} placeholder={tx('Block A')} className="input" /></Field><Field label={tx('Day on which the permit is needed')}><DateField name="target_on" defaultValue={s?.target_on ?? ''} /></Field>
          {!s && <Field label={tx('Papers to begin with')} hint={tx('Offices ask for a little more or less from town to town: change the list afterwards.')}><select name="template" defaultValue="tr" className="input">{(Object.keys(TEMPLATE_NAME) as Template[]).map((k) => <option key={k} value={k}>{TEMPLATE_NAME[k]}</option>)}</select></Field>}
          <Field label={tx('Note')}><textarea name="note" rows={2} maxLength={1000} defaultValue={s?.note ?? ''} className="input" /></Field><button className="btn-gold w-full">{tx('Save')}</button></form>
        {s && c?.steps.every((x) => !x.p.asked_on && !x.p.got_on && !x.p.returned_on) && <form action={dropSet} className="mt-4 border-t border-border pt-4"><input type="hidden" name="id" value={s.id} /><DeleteButton what={s.title} whole className="text-[13px] text-danger">{tx('Delete')}</DeleteButton></form>}
      </SidePanel>);
  }
  function PaperForm({ s, c, x }: { s: PermitSet; c: Chain; x?: Permit }) {
    const others = c.steps.map((y) => y.p).filter((y) => y.id !== x?.id);
    return (
      <SidePanel title={x ? tx('Edit the paper') : tx('Add a paper')} sub={x?.title ?? s.title} close={url({ set: s.id, id: x?.id })}>
        <form action={savePermit} className="space-y-3"><input type="hidden" name="set_id" value={s.id} />{x && <input type="hidden" name="id" value={x.id} />}
          <Field label={tx('Paper')} required><input name="title" required maxLength={160} defaultValue={x?.title} className="input" /></Field><Field label={tx('Office that gives it')}><input name="office" maxLength={160} defaultValue={x?.office ?? ''} className="input" /></Field>
          <Field label={tx('Usual time (days)')} hint={tx('From the application to the paper, weekends included')}><input name="days" inputMode="numeric" defaultValue={numberInput(x?.days ?? 10)} className="input tabular-nums" /></Field><Field label={tx('Who looks after it')} hint={tx('Gets a reminder when the office takes longer')}><PeopleSelect name="owner_id" list={people.list} value={x?.owner_id} /></Field>
          {others.length > 0 && <fieldset className="space-y-1 rounded-xl border border-border p-3 text-[13px]"><legend className="px-1 text-[12px] text-muted">{tx('Papers that have to be there first')}</legend>{others.map((y) => <label key={y.id} className="flex items-start gap-2"><input type="checkbox" name="after" value={y.id} defaultChecked={x?.after.includes(y.id)} className="mt-0.5" />{y.title}</label>)}</fieldset>}
          <Field label={tx('Number of the paper')}><input name="ref_no" maxLength={80} defaultValue={x?.ref_no ?? ''} className="input" /></Field><Field label={tx('Note')}><textarea name="note" rows={2} maxLength={1000} defaultValue={x?.note ?? ''} className="input" /></Field><button className="btn-gold w-full">{tx('Save')}</button></form>
        {x && !x.asked_on && !x.got_on && !x.returned_on && <form action={dropPermit} className="mt-4 border-t border-border pt-4"><input type="hidden" name="id" value={x.id} /><input type="hidden" name="set_id" value={s.id} /><DeleteButton what={x.title} className="text-[13px] text-danger">{tx('Delete')}</DeleteButton></form>}
      </SidePanel>);
  }
  async function Panel({ x, s, c }: { x: Step; s: PermitSet; c: Chain }) {
    const moves = await loadMoves(supabase, x.p.id), p = x.p, may = can || p.owner_id === user.id, need = c.steps.filter((y) => y.p.after.includes(p.id)).map((y) => y.p.title), Hidden = ({ kind }: { kind: string }) => <><input type="hidden" name="id" value={p.id} /><input type="hidden" name="set_id" value={s.id} /><input type="hidden" name="kind" value={kind} /></>;
    const says = x.state === 'got' ? tx('It is there since {d}.', { d: fmtDay(p.got_on) }) : x.state === 'over' ? tx('Asked for on {d}. The office usually takes {n} days: call them.', { d: fmtDay(p.asked_on), n: p.days }) : x.state === 'asked' ? tx('Asked for on {d}. It usually comes by {e}.', { d: fmtDay(p.asked_on), e: fmtDay(x.to) }) : x.state === 'returned' ? tx('The office sent it back on {d}. Put it right and ask again.', { d: fmtDay(p.returned_on) }) : x.state === 'now' ? tx('Nothing stands before it. Asked for today, it is there on {d}.', { d: fmtDay(x.to) }) : tx('First needed: {list}. It can be asked for on {d}.', { list: x.waits.map((w) => w.title).join(', '), d: fmtDay(x.from) });
    return (
      <SidePanel title={p.title} sub={[p.office, s.title].filter(Boolean).join(' · ')} close={url({ set: s.id })} actions={can && <Link href={url({ set: s.id, id: p.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}>
        <div className="space-y-5">
          <div className="space-y-2"><div className="flex flex-wrap gap-2"><Pill tone={PSTATE_TONE[x.state]}>{PSTATE_NAME[x.state]}</Pill>{x.decides && <Pill tone="danger">{tx('decides the day')}</Pill>}</div><p className="text-[14px]">{says}</p></div>
          {may && !p.got_on && !p.asked_on && <form action={stepPermit} className="grid grid-cols-1 items-end gap-3 rounded-xl border border-border p-4 sm:grid-cols-[minmax(0,1fr)_auto]"><Hidden kind="asked" /><Field label={tx('Asked for on')}><DateField name="on" max={today} defaultValue={today} /></Field><button className="btn-gold">{tx('It was asked for')}</button></form>}
          {may && !p.got_on && <details open={!!p.asked_on} className="rounded-xl border border-border p-4"><summary className="cursor-pointer text-[14px] font-semibold">{tx('The paper is there')}</summary><form action={stepPermit} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><Hidden kind="got" /><Field label={tx('Came on')}><DateField name="on" max={today} defaultValue={today} /></Field><Field label={tx('Number of the paper')}><input name="ref_no" maxLength={80} defaultValue={p.ref_no ?? ''} className="input" /></Field><button className={`${p.asked_on ? 'btn-gold' : 'btn-ghost'} sm:col-span-2`}>{tx('Save')}</button></form></details>}
          {may && p.asked_on && !p.got_on && <details className="rounded-xl border border-border p-4"><summary className="cursor-pointer text-[14px] font-semibold">{tx('The office sent it back')}</summary><form action={stepPermit} className="mt-3 space-y-3"><Hidden kind="returned" /><Field label={tx('Day')}><DateField name="on" max={today} defaultValue={today} /></Field><Field label={tx('What is missing?')} required><textarea name="note" rows={2} required maxLength={1000} className="input" /></Field><button className="btn-ghost w-full">{tx('Save')}</button></form></details>}
          <Props rows={[[tx('Usual time (days)'), p.days], [tx('Who looks after it'), p.owner_id ? people.name(p.owner_id) : tx('nobody yet')], [tx('Has to be there first'), p.after.length ? c.steps.filter((y) => p.after.includes(y.p.id)).map((y) => y.p.title).join(', ') : false], [tx('Waits for this paper'), need.length ? need.join(', ') : false], [tx('Number of the paper'), p.ref_no ?? false], [tx('Note'), p.note ?? false]]} />
          <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Files')}</p><Files supabase={supabase} type="cm_permit" id={p.id} back={url({ set: s.id, id: p.id })} can={can} /></div>
          {moves.length > 0 && <div><p className="mb-3 text-[12px] font-semibold text-muted">{tx('History')}</p><Timeline items={moves.map((m) => ({ when: fmtDay(m.on_day), who: people.name(m.by_user), tone: m.kind === 'got' ? 'ok' as const : m.kind === 'returned' ? 'danger' as const : 'muted' as const, text: `${MOVE_NAME[m.kind]}${m.note ? `: ${m.note}` : ''}` }))} /></div>}
          {may && (p.got_on || p.asked_on) && <form action={stepPermit} className="border-t border-border pt-4"><Hidden kind="back" /><button className="btn-ghost">{p.got_on ? tx('The paper is not there yet') : tx('It was not asked for yet')}</button></form>}
        </div>
      </SidePanel>);
  }
}
