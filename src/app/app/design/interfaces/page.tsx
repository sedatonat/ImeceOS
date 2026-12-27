import Link from 'next/link';
import DateField from '@/components/DateField';
import { Empty, Field, Pill, Props, Section, SidePanel, StatusTabs, Timeline } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDateTime, fmtDay } from '@/lib/format';
import { dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { EVENT_NAME, ifaceLate, ISTATUS_NAME, ISTATUS_TONE, type Iface } from '@/lib/design';
import { loadInterfaces, loadNames, loadProjects } from '@/lib/design-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { Left, PeopleSelect, ProjectPick, ProjectSelect } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { moveInterface, saveInterface } from '../actions';

type SP = { p?: string; t?: string; g?: string; k?: string; id?: string; new?: string; edit?: string };

/** What one discipline owes another: a square per pair, and every single piece of information with its day. */
export default async function Interfaces(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive();
  const today = todayIst(), [projects, names, people, rights, orgs] = await Promise.all([loadProjects(supabase), loadNames(supabase), loadPeople(supabase), loadRights(supabase, 'design'), supabase.from('dc_orgs').select('id, code, name, is_home').order('name').limit(300)]);
  const cur = projects.of(sp.p), all = await loadInterfaces(supabase, cur?.id), can = rights.has('design.interfaces.change'), others = (orgs.data ?? []).filter((o) => !o.is_home), org = (id: string | null) => others.find((o) => o.id === id)?.name;
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: sp.p, t: sp.t, g: sp.g, k: sp.k, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/design/interfaces${x.size ? `?${x}` : ''}`; };
  const live = all.filter((i) => i.status === 'open' || i.status === 'given'), used = [...new Set(live.flatMap((i) => [i.giver, i.taker]))], order = names.disciplines.map((d) => d.code), axis = [...order.filter((c) => used.includes(c)), ...used.filter((c) => !order.includes(c))];
  const cell = (g: string, k: string) => live.filter((i) => i.giver === g && i.taker === k);
  const inPair = (i: Iface) => (!sp.g || i.giver === sp.g) && (!sp.k || i.taker === sp.k), base = all.filter(inPair), byDay = (a: Iface, b: Iface) => a.needed_on.localeCompare(b.needed_on);
  const TABS = [{ k: 'late', l: tx('Late'), tone: 'danger' as const, xs: base.filter((i) => ifaceLate(i, today)) }, { k: 'open', l: ISTATUS_NAME.open, xs: base.filter((i) => i.status === 'open') }, { k: 'given', l: ISTATUS_NAME.given, tone: 'gold' as const, xs: base.filter((i) => i.status === 'given') }, { k: 'closed', l: tx('Closed'), xs: base.filter((i) => i.status === 'accepted' || i.status === 'dropped') }];
  const tab = TABS.find((t) => t.k === sp.t) ?? (TABS[0].xs.length ? TABS[0] : TABS[1]), list = [...tab.xs].sort(byDay), sel = all.find((i) => i.id === sp.id);
  const [log, doc] = sel ? await Promise.all([supabase.from('en_interface_log').select('id, event, note, old_on, new_on, created_by, created_at').eq('interface_id', sel.id).order('created_at', { ascending: false }).limit(100), sel.document_id ? supabase.from('dc_documents').select('id, number, title').eq('id', sel.document_id).maybeSingle() : null]) : [null, null];
  const side = (i: Iface, k: 'giver' | 'taker') => org(k === 'giver' ? i.giver_org_id : i.taker_org_id) ?? people.name(k === 'giver' ? i.giver_id : i.taker_id);
  const steps: { k: string; label: string; form: 'given' | 'plain' | 'note' | 'date' }[] = !sel ? [] : [
    ...(sel.status === 'open' && (can || sel.giver_id === user.id) ? [{ k: 'given', label: tx('The information was given'), form: 'given' as const }] : []), ...(sel.status === 'given' && (can || sel.taker_id === user.id) ? [{ k: 'accepted', label: tx('Accept it'), form: 'plain' as const }, { k: 'returned', label: tx('Send it back, something is missing'), form: 'note' as const }] : []),
    ...((sel.status === 'open' || sel.status === 'given') && (can || sel.giver_id === user.id || sel.taker_id === user.id) ? [{ k: 'date', label: tx('Change the day'), form: 'date' as const }] : []), ...((sel.status === 'open' || sel.status === 'given') && can ? [{ k: 'dropped', label: tx('No longer needed'), form: 'plain' as const }] : [])];
  const { data: docs } = sel?.status === 'open' && steps.some((x) => x.k === 'given') ? await supabase.from('dc_documents').select('id, number, title').eq('project_id', sel.project_id).eq('discipline', sel.giver).neq('status', 'void').order('number').limit(400) : { data: null };
  const disc = (name: string, value?: string) => <select name={name} required defaultValue={value ?? ''} className="input"><option value="">—</option>{names.disciplines.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}</select>;
  const orgPick = (name: string, value?: string | null) => <select name={name} defaultValue={value ?? ''} className="input"><option value="">{tx('Us')}</option>{others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>;
  return (
    <div>
      <PageTitle title={tx('Interfaces')} sub={tx('Which information one discipline waits for from another')}>
        <ProjectPick list={projects.list} cur={cur?.id} />
        {can && <Link href={url({ new: '1', id: undefined })} scroll={false} className="btn-gold">{tx('Ask for information')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {axis.length > 0 && (
          <Section title={tx('Who waits for whom')} sub={tx('Rows give, columns take. The number is what is still open; red means at least one is late.')} action={(sp.g || sp.k) && <Link href={url({ g: undefined, k: undefined })} className="text-[12px] text-gold hover:underline">{tx('Show all pairs')}</Link>}>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={tx('Who waits for whom')}>
              <table className="border-separate border-spacing-1 text-center text-[13px]">
                <thead><tr><th className="pe-2 text-start text-[11px] font-normal text-muted">{tx('Gives ↓ · takes →')}</th>{axis.map((c) => <th key={c} className="min-w-[72px] px-1 text-[11px] font-medium text-muted">{names.disc(c)}</th>)}</tr></thead>
                <tbody>{axis.map((g) => <tr key={g}><th className="whitespace-nowrap pe-2 text-start text-[12px] font-medium">{names.disc(g)}</th>{axis.map((k) => {
                  const xs = cell(g, k), late = xs.some((i) => ifaceLate(i, today)), on = sp.g === g && sp.k === k;
                  return <td key={k} className="p-0">{xs.length ? <Link href={on ? url({ g: undefined, k: undefined, t: undefined }) : url({ g, k, t: undefined, id: undefined })} scroll={false} aria-label={tx('{g} gives {k}: {n} open', { g: names.disc(g), k: names.disc(k), n: xs.length })} aria-current={on ? 'true' : undefined} className={`flex h-11 items-center justify-center rounded-lg border font-semibold tabular-nums transition hover:-translate-y-0.5 ${late ? 'border-danger/50 bg-danger/15 text-danger' : 'border-warn/40 bg-warn/10 text-warn'} ${on ? 'ring-2 ring-gold' : ''}`}>{xs.length}</Link>
                    : <span className={`block h-11 rounded-lg ${g === k ? 'bg-surface-2' : 'bg-surface-2/50'}`} />}</td>; })}</tr>)}</tbody>
              </table>
            </div>
          </Section>)}
        <section className="card overflow-hidden">
          <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.xs.length ? t.tone : undefined }))} cur={tab.k} href={(k) => url({ t: k })} />
          {list.length ? <ul className="divide-y divide-border/60">{list.map((i) => (
            <li key={i.id}><Link href={url({ t: tab.k, id: i.id })} scroll={false} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-gold/5">
              <span className="min-w-0 flex-1 basis-64"><span className="block text-[14px] font-medium">{i.title}</span><span className="block text-[12px] text-muted"><span className="code">{i.number}</span>{!cur && <> · {projects.of(i.project_id)?.job_no}</>} · {tx('{a} gives {b}', { a: names.disc(i.giver), b: names.disc(i.taker) })}</span></span>
              <span className="text-[12px] text-muted">{side(i, i.status === 'given' ? 'taker' : 'giver')}</span>
              <span className="flex items-center gap-2 text-[12px] text-muted">{fmtDay(i.needed_on)}{i.status === 'open' ? <Left days={dayDiff(today, i.needed_on)} /> : <Pill tone={ISTATUS_TONE[i.status]}>{ISTATUS_NAME[i.status]}</Pill>}</span>
            </Link></li>))}</ul> : <Empty title={all.length ? tx('Nothing here') : tx('No interface yet')} text={all.length ? undefined : tx('Write what one discipline needs from another and by when. Most drawings wait not for a drawer but for one number.')} />}
        </section>
      </div>

      {sel && !sp.edit && (
        <SidePanel title={sel.title} sub={<><span className="code">{sel.number}</span> · {projects.of(sel.project_id)?.name}</>} close={url({ t: tab.k })} actions={can && (sel.status === 'open' || sel.status === 'given') ? <Link href={url({ t: tab.k, id: sel.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link> : undefined}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2"><Pill tone={ISTATUS_TONE[sel.status]}>{ISTATUS_NAME[sel.status]}</Pill>{sel.status === 'open' && <Left days={dayDiff(today, sel.needed_on)} />}</div>
            {sel.detail && <p className="whitespace-pre-line text-[14px]">{sel.detail}</p>}
            <Props rows={[[tx('Gives it'), `${names.disc(sel.giver)} · ${side(sel, 'giver')}`], [tx('Takes it'), `${names.disc(sel.taker)} · ${side(sel, 'taker')}`], [tx('Needed on'), fmtDay(sel.needed_on)], [tx('Given on'), sel.given_on ? fmtDay(sel.given_on) : false], [tx('Accepted on'), sel.accepted_on ? fmtDay(sel.accepted_on) : false], [tx('Document'), doc?.data ? <Link key="d" href={`/app/dcc/documents/${doc.data.id}`} className="text-gold hover:underline">{doc.data.number}</Link> : false]]} />
            {steps.map((x, n) => (
              <details key={x.k} open={n === 0} className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-[14px] font-medium">{x.label}</summary>
                <form action={moveInterface} className="mt-3 grid grid-cols-1 gap-3">
                  <input type="hidden" name="id" value={sel.id} /><input type="hidden" name="step" value={x.k} /><input type="hidden" name="back" value={url({ t: undefined, id: sel.id })} />
                  {x.form === 'given' && !!docs?.length && <Field label={tx('In which document')}><select name="document_id" className="input"><option value="">—</option>{docs.map((d) => <option key={d.id} value={d.id}>{d.number} · {d.title}</option>)}</select></Field>}
                  {x.form === 'date' && <Field label={tx('New day')} required><DateField name="on" required /></Field>}
                  {x.form !== 'plain' && <Field label={x.form === 'given' ? tx('What was given') : x.form === 'date' ? tx('Why does the day change') : tx('What is missing')} required={x.form !== 'given'}><textarea name="note" rows={2} maxLength={1000} required={x.form !== 'given'} className="input" /></Field>}
                  <button className={n === 0 ? 'btn-gold' : 'btn-ghost'}>{x.form === 'plain' ? x.label : tx('Save')}</button>
                </form></details>))}
            <div><p className="mb-3 text-[12px] font-semibold text-muted">{tx('What happened')}</p><Timeline items={(log?.data ?? []).map((l) => ({ when: fmtDateTime(l.created_at), who: people.name(l.created_by), tone: l.event === 'accepted' ? 'ok' as const : l.event === 'returned' ? 'danger' as const : l.event === 'given' ? 'gold' as const : 'muted' as const, text: <>{EVENT_NAME[l.event]}{l.event === 'date' && <> · {fmtDay(l.old_on)} → {fmtDay(l.new_on)}</>}{l.note && <span className="block text-muted">{l.note}</span>}</> }))} /></div>
          </div>
        </SidePanel>)}

      {can && (sp.new || (sel && sp.edit)) && (() => { const i = sp.edit ? sel : undefined; return (
        <SidePanel title={i ? tx('Edit') : tx('Ask for information')} sub={i ? i.number : tx('One line, one day, one person on each side.')} close={url({ t: tab.k, id: i?.id })}>
          <form action={saveInterface} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {i && <input type="hidden" name="id" value={i.id} />}
            {!i && <Field label={tx('Project')} required><ProjectSelect list={projects.live} value={cur?.id} required /></Field>}
            {!i && <Field label={tx('Needed on')} required><DateField name="needed_on" required /></Field>}
            <Field label={tx('What is needed')} wide required><input name="title" required maxLength={200} defaultValue={i?.title} placeholder={tx('Pump weights and anchor positions')} className="input" /></Field>
            <Field label={tx('Who gives it')} required>{disc('giver', i?.giver ?? sp.g)}</Field>
            <Field label={tx('Who takes it')} required>{disc('taker', i?.taker ?? sp.k)}</Field>
            <Field label={tx('Person who gives it')}><PeopleSelect name="giver_id" list={people.list} value={i?.giver_id} /></Field>
            <Field label={tx('Person who takes it')}><PeopleSelect name="taker_id" list={people.list} value={i ? i.taker_id : user.id} /></Field>
            <details className="sm:col-span-2" open={!!(i?.detail || i?.giver_org_id || i?.taker_org_id)}><summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{tx('More details')}</summary><div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={tx('Company that gives it')}>{orgPick('giver_org_id', i?.giver_org_id)}</Field>
              <Field label={tx('Company that takes it')}>{orgPick('taker_org_id', i?.taker_org_id)}</Field>
              <Field label={tx('Detail')} wide><textarea name="detail" rows={3} maxLength={2000} defaultValue={i?.detail ?? ''} className="input" /></Field></div></details>
            <button className="btn-gold sm:col-span-2">{i ? tx('Save') : tx('Ask')}</button>
          </form>
        </SidePanel>); })()}
    </div>
  );
}
