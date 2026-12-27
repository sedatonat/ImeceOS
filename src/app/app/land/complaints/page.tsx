import Link from 'next/link';
import { Clock, MessageSquareWarning, Repeat2, Timer } from 'lucide-react';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Bar, Empty, Field, Pill, Props, Section, Select, SidePanel, Stat, StatGrid, StatusTabs, Timeline } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { answerRate, byTrouble, CSTEP_NAME, kmText, TROUBLE_NAME, TROUBLES, vowState, waitsLong, type Complaint, type Vow } from '@/lib/land';
import { loadComplaints, loadSteps } from '@/lib/land-server';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { PeopleSelect, ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { saveComplaint, stepComplaint } from '../actions';
import { VowPill } from '../promises/parts';
import { only } from '@/lib/only';

type SP = { all?: string; p?: string; t?: string; k?: string; id?: string; new?: string; edit?: string };

/** What the people next door complain about, who answers, and whether the same trouble comes back. */
export default async function Complaints(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive(), today = todayIst(), [rights, projects, rows, people, { data: again }] = await Promise.all([loadRights(supabase, 'land'), loadProjects(supabase), loadComplaints(supabase, sp.p), loadPeople(supabase), supabase.from('la_complaint_steps').select('complaint_id').eq('kind', 'again').order('id').limit(5000)]);
  const can = rights.has('land.complaints.change'), add = can || rights.has('land.complaints.create'), sees = rights.has('land.records.view'), url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, t: sp.t, k: sp.k, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/land/complaints${q ? `?${q}` : ''}`; };
  const from = addDays(today, -90), kinds = byTrouble(rows, from), list = sp.k ? rows.filter((c) => c.kind === sp.k) : rows, wait = list.filter((c) => c.state === 'open').sort((a, b) => a.answer_by.localeCompare(b.answer_by) || a.number.localeCompare(b.number)), answered = list.filter((c) => c.state === 'answered'), closed = list.filter((c) => c.state === 'closed'), late = wait.filter((c) => waitsLong(c, today)), rate = answerRate(rows, addDays(today, -180), today), back = new Set((again ?? []).map((x) => x.complaint_id as string)), twice = rows.filter((c) => back.has(c.id));
  const TABS = [{ k: 'open', l: tx('Waits for an answer'), xs: wait, tone: late.length ? 'danger' as const : undefined }, { k: 'answered', l: tx('Answered, not closed'), xs: answered }, { k: 'closed', l: tx('Closed'), xs: closed }], tab = TABS.find((t) => t.k === sp.t) ?? (wait.length ? TABS[0] : answered.length ? TABS[1] : TABS[2]), top = Math.max(1, ...kinds.map((x) => x.n));
  const sites = [...new Set(rows.map((c) => c.project_id))], sel = rows.find((c) => c.id === sp.id) ?? (sp.id && sp.p ? (await loadComplaints(supabase)).find((c) => c.id === sp.id) : undefined), place = (c: Complaint) => [!sp.p ? projects.of(c.project_id)?.job_no : null, c.km !== null ? kmText(c.km) : null, c.place].filter(Boolean).join(' · ');
  const Day = ({ c }: { c: Complaint }) => { if (c.state === 'closed') return <Pill tone="ok">{tx('closed on {d}', { d: fmtDay(c.closed_on) })}</Pill>; if (c.state === 'answered') return <Pill tone="info">{tx('answered on {d}', { d: fmtDay(c.answered_on) })}</Pill>; const n = dayDiff(today, c.answer_by); return <Pill tone={n < 0 ? 'danger' : n <= 2 ? 'warn' : 'muted'}>{n < 0 ? tx('{n} days late', { n: -n }) : n === 0 ? tx('Today') : tx('{n} days left', { n })}</Pill>; };
  return (
    <div>
      <PageTitle title={tx('Complaints of neighbours')} sub={tx('Whoever hears it writes it down; every neighbour gets an answer by a day')}>
        {(sites.length > 1 || sp.p) && <ProjectPick list={projects.list.filter((p) => sites.includes(p.id) || p.id === sp.p)} cur={sp.p} />}
        {add && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Enter a complaint')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!sees && <p className="card px-4 py-3 text-[13px] text-muted">{tx('You see the complaints that you entered or that you answer.')}</p>}
        {!rows.length ? <div className="card"><Empty icon={MessageSquareWarning} title={tx('No complaint is entered')} text={tx('Dust on the washing, a crack in the wall, a blocked way: enter it on the phone while the neighbour is still there.')} action={add && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Enter a complaint')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Waits for an answer')} value={wait.length} icon={MessageSquareWarning} tone={late.length ? 'danger' : wait.length ? 'warn' : 'ok'} href={wait.length ? url({ t: 'open' }) : undefined} sub={late.length ? tx('the day of {n} has passed', { n: late.length }) : tx('none is late')} />
            <Stat label={tx('Answered in time')} value={rate.n ? tx('{n}%', { n: Math.round((rate.good / rate.n) * 100) }) : '—'} icon={Clock} sub={tx('{a} of {b} in six months', { a: rate.good, b: rate.n })} />
            <Stat label={tx('Time to an answer')} value={rate.days === null ? '—' : tx('{n} days', { n: fmtNum(rate.days, 1) })} icon={Timer} sub={tx('average of six months')} />
            <Stat label={tx('Troubles that came back')} value={twice.length} icon={Repeat2} tone={twice.length ? 'warn' : 'ok'} sub={tx('the same trouble after an answer')} />
          </StatGrid>
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <section className="card overflow-hidden">
              <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.xs.length ? t.tone : undefined }))} cur={tab.k} href={(k) => url({ t: k })} />
              {sp.k && <p className="border-b border-border px-4 py-2 text-[13px]">{tx('Only: {k}', { k: TROUBLE_NAME[sp.k as Complaint['kind']] ?? sp.k })} <Link href={url({ k: undefined })} className="text-gold hover:underline">{tx('Show all')}</Link></p>}
              {tab.xs.length ? <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Complaint')}</th><th className="hidden md:table-cell">{tx('Kind')}</th><th className="hidden lg:table-cell">{tx('Who answers')}</th><th className="hidden sm:table-cell">{tx('Came on')}</th><th className="text-end">{tx('State')}</th></tr></thead>
                <tbody>{firstRows(tab.xs, sp).map((c) => <tr key={c.id} className={`group ${sel?.id === c.id ? 'bg-gold/10' : ''}`}><td><Link href={url({ id: c.id })} scroll={false} className="block"><span className="line-clamp-2 font-medium group-hover:text-gold">{c.what}</span><span className="block text-[12px] text-muted"><span className="code">{c.number}</span>{place(c) ? ` · ${place(c)}` : ''}{c.person ? ` · ${c.person}` : ''}{back.has(c.id) ? ` · ${tx('came back')}` : ''}</span></Link></td><td className="hidden md:table-cell">{TROUBLE_NAME[c.kind]}</td><td className="hidden lg:table-cell">{c.owner_id ? people.name(c.owner_id) : <span className="text-danger">{tx('nobody yet')}</span>}</td><td className="hidden whitespace-nowrap sm:table-cell">{fmtDay(c.on_day)}</td><td className="text-end"><Day c={c} /></td></tr>)}</tbody></table><MoreRows of={tab.xs.length} /></div>
                : <Empty compact title={tx('Nothing here')} />}
            </section>
            <Section title={tx('What do they complain about?')} sub={tx('In the last 90 days')}>
              {kinds.length ? <ul className="space-y-3">{kinds.map((x) => <li key={x.k}><Link href={url({ k: sp.k === x.k ? undefined : x.k })} className={`block text-[13px] hover:text-gold ${sp.k === x.k ? 'text-gold' : ''}`}><span className="mb-1 flex justify-between gap-3"><span>{TROUBLE_NAME[x.k]}</span><span className="tabular-nums"><b>{x.n}</b>{x.open ? <span className="text-muted"> · {tx('{n} open', { n: x.open })}</span> : null}</span></span><Bar value={x.n} max={top} /></Link></li>)}</ul> : <p className="text-[13px] text-muted">{tx('Nothing in this time.')}</p>}
            </Section>
          </div>
        </>}
      </div>
      {add && sp.new ? <Form /> : sel ? (sp.edit && can ? <Form c={sel} /> : <Panel c={sel} />) : null}
    </div>);

  async function Form({ c }: { c?: Complaint }) {
    const name = c?.parcel_id ? (await supabase.from('la_parcels').select('name').eq('id', c.parcel_id).maybeSingle()).data?.name : '';
    return (
      <SidePanel wide title={c ? tx('Edit the complaint') : tx('Enter a complaint')} sub={c?.number ?? tx('In the words of the neighbour')} close={c ? url({ id: c.id }) : url({})}>
        <form action={saveComplaint} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="p" value={sp.p ?? ''} />
          {c ? <input type="hidden" name="id" value={c.id} /> : <Field label={tx('Project')} required wide><select name="project_id" required defaultValue={sp.p ?? only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>}
          <Field label={tx('What happened')} required wide><textarea name="what" rows={3} required maxLength={2000} defaultValue={c?.what} className="input" /></Field>
          <Field label={tx('Kind')} required><Select name="kind" required defaultValue={c?.kind ?? ''} className="input"><option value="">—</option>{TROUBLES.map((k) => <option key={k} value={k}>{TROUBLE_NAME[k]}</option>)}</Select></Field><Field label={tx('Day')}><DateField name="on" max={today} defaultValue={c?.on_day ?? today} /></Field>
          <Field label={tx('Name of the neighbour')}><input name="person" maxLength={160} defaultValue={c?.person ?? ''} className="input" /></Field><Field label={tx('Phone')} hint={tx('For the answer')}><input name="phone" type="tel" maxLength={40} defaultValue={c?.phone ?? ''} className="input" /></Field>
          <Field label={tx('Place')}><input name="place" maxLength={160} defaultValue={c?.place ?? ''} placeholder={tx('Second house behind the school')} className="input" /></Field><div className="grid grid-cols-2 gap-3"><Field label={tx('Kilometre')}><input name="km" defaultValue={c?.km === null || !c ? '' : kmText(c.km)} placeholder="24+350" className="input tabular-nums" /></Field><Field label={tx('Parcel')}><input name="parcel" maxLength={60} defaultValue={name ?? ''} placeholder="112/7" className="input" /></Field></div>
          <Field label={tx('Answer by')} hint={c ? undefined : tx('Empty: within seven days')}><DateField name="answer_by" defaultValue={c?.answer_by ?? ''} /></Field><Field label={tx('Who answers')} hint={tx('Gets a reminder before the day')}><PeopleSelect name="owner_id" list={people.list} value={c?.owner_id} /></Field>
          <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
      </SidePanel>);
  }
  async function Panel({ c }: { c: Complaint }) {
    const [steps, { data: vows }, parcel] = await Promise.all([loadSteps(supabase, c.id), supabase.from('la_promises').select('id, what, due_on, done_on').eq('complaint_id', c.id).order('due_on').order('id').limit(50), c.parcel_id ? supabase.from('la_parcels').select('id, name').eq('id', c.parcel_id).maybeSingle().then((r) => r.data) : null]), may = can || c.owner_id === user.id, here = url({ id: c.id });
    return (
      <SidePanel wide title={TROUBLE_NAME[c.kind]} sub={<><span className="code">{c.number}</span> · {projects.of(c.project_id)?.name}</>} close={url({})} actions={can && c.state !== 'closed' && <Link href={url({ id: c.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}>
        <div className="space-y-5">
          <div className="space-y-2"><Day c={c} /><p className="whitespace-pre-line text-[14px]">{c.what}</p></div>
          {may && c.state !== 'closed' && <form action={stepComplaint} data-reset className="grid grid-cols-1 gap-3 rounded-xl border border-border p-4 sm:grid-cols-2"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="back" value={here} /><Field label={tx('What was done or said')} required wide><textarea name="note" rows={2} required maxLength={2000} className="input" /></Field><Field label={tx('Day')}><DateField name="on" max={today} defaultValue={today} /></Field>
            <div className="flex flex-wrap items-end justify-end gap-2">{c.state === 'open' ? <><button name="kind" value="note" className="btn-ghost">{tx('Only a note')}</button><button name="kind" value="answered" className="btn-gold">{tx('Answered')}</button></> : <><button name="kind" value="again" className="btn-ghost">{tx('It came back')}</button><button name="kind" value="closed" className="btn-gold">{tx('The neighbour is content: close')}</button></>}</div></form>}
          {may && c.state === 'closed' && <details className="rounded-xl border border-border p-4"><summary className="cursor-pointer text-[14px] font-semibold">{tx('The same trouble came back')}</summary><form action={stepComplaint} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="back" value={here} /><Field label={tx('What happened')} required wide><textarea name="note" rows={2} required maxLength={2000} className="input" /></Field><button name="kind" value="again" className="btn-gold sm:col-span-2">{tx('Open it again')}</button></form></details>}
          {(vows?.length || rights.has('land.promises.change')) ? <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('What was promised')}</p>{vows?.length ? <ul className="divide-y divide-border/60">{(vows as Vow[]).map((v) => <li key={v.id}><Link href={`/app/land/promises?id=${v.id}`} className="flex items-center justify-between gap-4 py-2 text-[13px] hover:text-gold"><span>{v.what}</span><VowPill s={vowState(v, today)} v={v} today={today} /></Link></li>)}</ul> : <p className="text-[13px] text-muted">{tx('Nothing is entered.')}</p>}{rights.has('land.promises.change') && <Link href={`/app/land/promises?p=${c.project_id}&new=1&complaint=${c.id}`} className="mt-2 inline-block text-[13px] text-gold hover:underline">{tx('Enter a promise')}</Link>}</div> : null}
          <Props rows={[[tx('Neighbour'), c.person ?? false], [tx('Phone'), c.phone ? <a key="t" href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} className="text-gold hover:underline">{c.phone}</a> : false], [tx('Place'), c.place ?? false], [tx('Kilometre'), c.km !== null ? kmText(c.km) : false], [tx('Parcel'), parcel ? <Link key="p" href={`/app/land?p=${c.project_id}&id=${parcel.id}`} className="text-gold hover:underline">{parcel.name}</Link> : false], [tx('Came on'), fmtDay(c.on_day)], [tx('Answer by'), c.state === 'open' ? fmtDay(c.answer_by) : false], [tx('Who answers'), c.owner_id ? people.name(c.owner_id) : tx('nobody yet')]]} />
          <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Photos and papers')}</p><Files supabase={supabase} type="la_complaint" id={c.id} back={here} can={can} /></div>
          {steps.length > 0 && <div><p className="mb-3 text-[12px] font-semibold text-muted">{tx('What happened since')}</p><Timeline items={steps.map((s) => ({ when: fmtDay(s.on_day), who: people.name(s.by_user), tone: s.kind === 'again' ? 'danger' as const : s.kind === 'closed' ? 'ok' as const : s.kind === 'answered' ? 'info' as const : 'muted' as const, text: `${CSTEP_NAME[s.kind]}: ${s.note}` }))} /></div>}
        </div>
      </SidePanel>);
  }
}
