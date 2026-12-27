import Link from 'next/link';
import { CircleAlert, Clock, ShieldCheck, Wrench } from 'lucide-react';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Bar, Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { addDays, dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { defectLate, DSTATUS_NAME, DSTATUS_TONE, isOpen, type Defect, type DStatus } from '@/lib/completions';
import { loadDefects, loadProjects, loadSystems, loadVendors, loadWarranties } from '@/lib/completions-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { Left, PeopleSelect, ProjectPick, ProjectSelect } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { moveDefect, saveDefect } from '../actions';
import { DayLeft, SystemSelect } from '../parts';

type SP = { p?: string; t?: string; v?: string; id?: string; edit?: string; new?: string };

/** The time after the handover: until when we are liable, what is broken now and who repairs it, and what we get back at the end. */
export default async function Warranty(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), projects = await loadProjects(supabase), cur = projects.of(sp.p);
  const [times, all, people, vendors, rights, { data: letters }] = await Promise.all([loadWarranties(supabase, today), loadDefects(supabase), loadPeople(supabase), loadVendors(supabase), loadRights(supabase, 'completions'),
    supabase.from('fin_bonds').select('id, project_id, bond_type, bond_no, expiry_date').eq('direction', 'given').eq('status', 'active').in('bond_type', ['performance', 'warranty', 'retention']).limit(1000)]);
  const can = rights.has('completions.defects.change'), url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: sp.p, t: sp.t, v: sp.v, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/completions/warranty${x.size ? `?${x}` : ''}`; };
  const mine = all.filter((d) => !cur || d.project_id === cur.id), base = mine.filter((d) => !sp.v || d.vendor_id === sp.v), open = mine.filter(isOpen), late = open.filter((d) => defectLate(d, today)), shownTimes = times.filter((w) => !cur || w.project_id === cur.id), nextEnd = shownTimes.find((w) => w.left >= 0);
  const rank = (d: Defect) => `${d.urgent && isOpen(d) ? 0 : 1}${d.due_on ?? '9999'}${d.reported_on}`, order = (a: Defect, b: Defect) => rank(a).localeCompare(rank(b));
  const TABS = (['open', 'given', 'fixed', 'closed', 'refused'] as DStatus[]).map((k) => ({ k, l: DSTATUS_NAME[k], tone: DSTATUS_TONE[k], xs: base.filter((d) => d.status === k).sort(k === 'closed' || k === 'refused' ? (a, b) => (b.closed_on ?? '').localeCompare(a.closed_on ?? '') : order) })), tab = TABS.find((t) => t.k === sp.t) ?? TABS.find((t) => t.xs.length) ?? TABS[0];
  const firms = [...mine.filter((d) => d.vendor_id && d.status !== 'refused').reduce((m, d) => m.set(d.vendor_id!, [...(m.get(d.vendor_id!) ?? []), d]), new Map<string, Defect[]>())].map(([v, xs]) => { const done = xs.filter((d) => d.given_on && d.fixed_on); return { v, n: xs.length, open: xs.filter((d) => isOpen(d) && d.status !== 'fixed').length, late: xs.filter((d) => defectLate(d, today)).length, days: done.length ? Math.round(done.reduce((a, d) => a + dayDiff(d.given_on!, d.fixed_on!), 0) / done.length) : null }; }).sort((a, b) => b.late - a.late || b.open - a.open || b.n - a.n);
  const sel = all.find((d) => d.id === sp.id), systems = sel || (sp.new && cur) ? await loadSystems(supabase, sel?.project_id ?? cur!.id) : [], sysName = systems.find((s) => s.id === sel?.system_id)?.name, name = (id: string) => projects.of(id)?.name ?? '—';
  const inTime = new Set(times.map((w) => w.project_id)), choices = [...projects.list].sort((a, b) => Number(inTime.has(b.id)) - Number(inTime.has(a.id)));
  const steps: { k: DStatus; label: string; form: 'give' | 'day' | 'note' | 'plain'; ask?: string; need?: boolean }[] = !sel ? [] : [
    ...(sel.status === 'open' ? [{ k: 'given' as const, label: tx('Give it to the firm'), form: 'give' as const }] : []), ...(sel.status === 'given' ? [{ k: 'fixed' as const, label: tx('It was repaired'), form: 'day' as const }] : []),
    ...(sel.status === 'fixed' ? [{ k: 'closed' as const, label: tx('The client accepts the repair'), form: 'note' as const, ask: tx('Who accepted it') }, { k: 'given' as const, label: tx('Not repaired properly, back to the firm'), form: 'plain' as const }] : []),
    ...(sel.status === 'open' || sel.status === 'given' ? [{ k: 'refused' as const, label: tx('Not our responsibility'), form: 'note' as const, ask: tx('Why not'), need: true }] : []), ...(sel.status === 'closed' || sel.status === 'refused' ? [{ k: 'open' as const, label: tx('Open it again'), form: 'plain' as const }] : [])];
  const more = (d?: Defect) => <>
    <Field label={tx('System')}><SystemSelect list={systems} value={d?.system_id} /></Field><Field label={tx('Reported by')}><input name="reported_by" maxLength={120} defaultValue={d?.reported_by ?? ''} className="input" /></Field>
    <Field label={tx('Firm that repairs it')} wide><PeopleSelect name="vendor_id" list={vendors.list} value={d?.vendor_id} /></Field><Field label={tx('In charge')}><PeopleSelect name="owner_id" list={people.list} value={d?.owner_id} /></Field><Field label={tx('Repaired by')}><DateField name="due_on" defaultValue={d?.due_on ?? ''} /></Field>
    <Field label={tx('Detail')} wide><textarea name="detail" rows={3} maxLength={2000} defaultValue={d?.detail ?? ''} className="input" /></Field></>;
  return (
    <div>
      <PageTitle title={tx('Warranty time')} sub={tx('Until when we are liable, and what is broken now')}>
        <ProjectPick list={projects.list} cur={cur?.id} />
        {can && <Link href={url({ new: '1', id: undefined })} scroll={false} className="btn-gold">{tx('Report a warranty defect')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Open defects')} value={open.length} icon={Wrench} tone={open.some((d) => d.urgent) ? 'danger' : open.length ? 'warn' : 'ok'} sub={tx('{n} of them urgent', { n: open.filter((d) => d.urgent).length })} href="#defects" />
          <Stat label={tx('Repair is late')} value={late.length} icon={CircleAlert} tone={late.length ? 'danger' : undefined} sub={late.length ? tx('the oldest for {n} days', { n: Math.max(...late.map((d) => dayDiff(d.due_on!, today))) }) : tx('every firm is in time')} href="#defects" />
          <Stat label={tx('Repaired, to be shown')} value={open.filter((d) => d.status === 'fixed').length} icon={ShieldCheck} tone={open.some((d) => d.status === 'fixed') ? 'gold' : undefined} sub={tx('closed when the client accepts')} href={url({ t: 'fixed' })} />
          <Stat label={tx('Next warranty end')} value={nextEnd ? fmtDay(nextEnd.until) : '—'} icon={Clock} sub={nextEnd ? name(nextEnd.project_id) : tx('no project in its warranty time')} />
        </StatGrid>

        {shownTimes.length > 0 && <Section title={tx('Projects in their warranty time')} sub={tx('It runs from the last provisional acceptance, for the months in the contract')} pad={false}>
          <ul className="divide-y divide-border/60">{shownTimes.map((w) => { const ds = all.filter((d) => d.project_id === w.project_id && isOpen(d)).length, own = (letters ?? []).filter((l) => l.project_id === w.project_id), short = own.filter((l) => l.expiry_date && l.expiry_date < w.until); return (
            <li key={w.project_id} className="grid grid-cols-1 gap-x-6 gap-y-2 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
              <div className="min-w-0"><Link href={url({ p: w.project_id })} className="text-[14px] font-medium hover:text-gold">{name(w.project_id)}</Link><span className="block text-[12px] text-muted">{ds ? tx('{n} open defects', { n: ds }) : tx('no open defect')}{w.signed < w.systems && <> · {tx('{a} of {b} systems accepted', { a: w.signed, b: w.systems })}</>}</span></div>
              <div><Bar value={w.share} tone={w.left < 0 ? 'danger' : w.left <= 60 ? 'warn' : 'ok'} h={8} ticks={false} /><span className="mt-1 flex flex-wrap justify-between gap-2 text-[12px] text-muted"><span>{fmtDay(w.from)}</span><span>{tx('{n} months', { n: w.months })}</span><span>{fmtDay(w.until)}</span></span></div>
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted lg:justify-end"><Left days={w.left} />{own.length > 0 && <Link href="/app/cost/bonds" className={`hover:text-gold ${short.length ? 'text-warn' : ''}`}>{w.left < 0 ? tx('{n} guarantee letters to ask back', { n: own.length }) : short.length ? tx('{n} guarantee letters end earlier', { n: short.length }) : tx('{n} guarantee letters with the client', { n: own.length })}</Link>}{w.left < 60 && w.final < w.systems && <Link href={`/app/completions?p=${w.project_id}`} className="text-gold hover:underline">{tx('Prepare the final acceptance')}</Link>}</div>
            </li>); })}</ul>
        </Section>}

        <div id="defects" className={`grid scroll-mt-4 grid-cols-1 items-start gap-4 ${firms.length ? 'xl:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
          <section className="card overflow-hidden">
            <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.xs.length ? t.tone : undefined }))} cur={tab.k} href={(k) => url({ t: k, id: undefined })} />
            {sp.v && <p className="flex items-center gap-2 border-b border-border/60 px-4 py-2 text-[13px] text-muted">{vendors.name(sp.v)}<Link href={url({ v: undefined })} scroll={false} className="text-gold hover:underline">{tx('Show all')}</Link></p>}
            {tab.xs.length ? <ul className="divide-y divide-border/60">{tab.xs.slice(0, 200).map((d) => (
              <li key={d.id}><Link href={url({ t: tab.k, id: d.id })} scroll={false} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-gold/5">
                <span className="min-w-0 flex-1 basis-64"><span className="block text-[14px] font-medium">{d.urgent && isOpen(d) && <span className="me-2 align-middle"><Pill tone="danger">{tx('Urgent')}</Pill></span>}{d.title}</span><span className="block text-[12px] text-muted"><span className="code">{d.number}</span>{!cur && <> · {name(d.project_id)}</>}{d.place && <> · {d.place}</>}</span></span>
                <span className="min-w-0 text-[12px] text-muted">{vendors.name(d.vendor_id) ?? (d.owner_id ? people.name(d.owner_id) : tx('nobody yet'))}</span>
                <span className="text-[13px] text-muted">{isOpen(d) ? d.due_on && d.status !== 'fixed' ? <DayLeft day={d.due_on} today={today} /> : tx('reported {d}', { d: fmtDay(d.reported_on) }) : fmtDay(d.closed_on)}</span>
              </Link></li>))}</ul> : <Empty title={all.length ? tx('Nothing here') : tx('No defect was reported')} text={all.length ? undefined : tx('When the client calls about a leak or a door, write it here in two lines; the firm that did the work gets the day.')} />}
          </section>
          {firms.length > 0 && <Section title={tx('Firms')} sub={tx('Who repairs, and how fast')} pad={false}><div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Firm')}</th><th className="text-end">{tx('Open')}</th><th className="text-end">{tx('Days to repair')}</th></tr></thead>
            <tbody>{firms.slice(0, 12).map((r) => <tr key={r.v}><td><Link href={url({ v: sp.v === r.v ? undefined : r.v, t: undefined })} scroll={false} className={`hover:text-gold ${sp.v === r.v ? 'text-gold' : ''}`}>{vendors.name(r.v)}</Link></td><td className="text-end tabular-nums">{r.open}{r.late > 0 && <span className="block text-[12px] text-danger whitespace-nowrap">{tx('{n} late', { n: r.late })}</span>}</td><td className="text-end tabular-nums">{r.days ?? '—'}</td></tr>)}</tbody></table></div></Section>}
        </div>
      </div>

      {sel && !sp.edit && (
        <SidePanel title={sel.title} sub={<><span className="code">{sel.number}</span> · {name(sel.project_id)}</>} close={url({ id: undefined })} actions={can && isOpen(sel) ? <Link href={url({ id: sel.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link> : undefined}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">{sel.urgent && isOpen(sel) && <Pill tone="danger">{tx('Urgent')}</Pill>}<Pill tone={DSTATUS_TONE[sel.status]}>{DSTATUS_NAME[sel.status]}</Pill>{(sel.status === 'open' || sel.status === 'given') && sel.due_on && <DayLeft day={sel.due_on} today={today} />}</div>
            {sel.detail && <p className="whitespace-pre-line text-[14px]">{sel.detail}</p>}
            <Props rows={[[tx('Place'), sel.place ?? false], [tx('System'), sysName ?? false], [tx('Reported'), `${fmtDay(sel.reported_on)}${sel.reported_by ? ` · ${sel.reported_by}` : ''}`], [tx('Firm that repairs it'), vendors.name(sel.vendor_id) ?? false], [tx('In charge'), sel.owner_id ? people.name(sel.owner_id) : false], [tx('Given on'), sel.given_on ? fmtDay(sel.given_on) : false], [tx('Repaired on'), sel.fixed_on ? fmtDay(sel.fixed_on) : false], [tx('Closed on'), sel.closed_on ? fmtDay(sel.closed_on) : false], [sel.status === 'refused' ? tx('Why not') : tx('Accepted by'), sel.closing_note ?? false]]} />
            {can && steps.map((x, n) => (
              <details key={x.k + x.label} open={n === 0 && isOpen(sel)} className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-[14px] font-medium">{x.label}</summary>
                <form action={moveDefect} className="mt-3 grid grid-cols-1 gap-3"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="status" value={x.k} /><input type="hidden" name="back" value={url({ t: undefined, id: sel.id })} />
                  {x.form === 'give' && <><Field label={tx('Firm that repairs it')}><PeopleSelect name="vendor_id" list={vendors.list} value={sel.vendor_id} /></Field><Field label={tx('In charge')}><PeopleSelect name="owner_id" list={people.list} value={sel.owner_id} /></Field><Field label={tx('Repaired by')}><DateField name="due_on" defaultValue={sel.due_on ?? addDays(today, sel.urgent ? 2 : 14)} /></Field></>}
                  {x.form === 'day' && <Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field>}
                  {x.form === 'note' && <Field label={x.ask!} required={x.need}><textarea name="closing_note" rows={2} maxLength={1000} required={x.need} className="input" /></Field>}
                  <button className={n === 0 ? 'btn-gold' : 'btn-ghost'}>{x.form === 'plain' ? x.label : tx('Save')}</button></form></details>))}
            <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Photos and files')}</p><Files supabase={supabase} type="cm_defect" id={sel.id} back={url({ id: sel.id })} can={can} /></div>
          </div>
        </SidePanel>)}

      {can && (sp.new || (sel && sp.edit)) && (() => { const d = sp.edit ? sel : undefined; return (
        <SidePanel title={d ? tx('Edit') : tx('Report a warranty defect')} sub={d ? d.number : tx('What is broken and where. The rest can wait.')} close={url({ new: undefined, id: d?.id })}>
          <form action={saveDefect} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{d && <input type="hidden" name="id" value={d.id} />}{d && <input type="hidden" name="back" value={url({ id: d.id })} />}
            {!d && <Field label={tx('Project')} wide required><ProjectSelect list={choices} value={cur?.id} required /></Field>}
            <Field label={tx('What is broken')} wide required><input name="title" required maxLength={200} defaultValue={d?.title} placeholder={tx('Water comes through the ceiling')} className="input" /></Field>
            <Field label={tx('Where')} wide><input name="place" maxLength={160} defaultValue={d?.place ?? ''} placeholder={tx('Block B, 3rd floor, meeting room')} className="input" /></Field>
            <label className="flex min-h-[44px] items-center gap-2 text-[14px] sm:col-span-2"><input type="checkbox" name="urgent" defaultChecked={d?.urgent} className="h-4 w-4" />{tx('Urgent: somebody cannot work or live there')}</label>
            <details open={!!d} className="sm:col-span-2"><summary className="cursor-pointer text-[13px] text-muted hover:text-ink">{tx('More details')}</summary><div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">{more(d)}</div></details>
            <button className="btn-gold sm:col-span-2">{d ? tx('Save') : tx('Report it')}</button></form>
        </SidePanel>); })()}
    </div>
  );
}
