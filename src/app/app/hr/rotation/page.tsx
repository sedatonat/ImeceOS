import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FileWarning, Home, PlaneTakeoff, Settings2, Ticket } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { Empty, Field, Pill, Section, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addDays } from '@/lib/claims';
import { loadProjects } from '@/lib/design-server';
import { todayIst } from '@/lib/day';
import { fmtDay, fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { firstDays, lasts, ROTATION_STATE, ROTATION_TONE, sumSites, TAB, TABS, todo, weekDays, WHO, type RotationPerson, type RotationRule, type RotationSite, type RotationTab } from '@/lib/rotation';
import { loadCovers, loadRotationPeople, loadRotationPerson, loadRotationRules, loadRotationSites } from '@/lib/rotation-server';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { PeopleSelect } from '../../contracts/parts';
import { dropRotation, dropTrip, saveRenewal, saveRotation, saveTrip, tripBack } from './actions';
import { only } from '@/lib/only';

type SP = { p?: string; tab?: string; id?: string; rules?: string; s?: string };
const AT = '/app/hr/rotation', MOST = 250;

/** Sites far from home: who has to go home, whose ticket is missing, and whose permit would not last until the way back. */
export default async function RotationPage(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'hr'), today = todayIst();
  if (!rights.has('hr.employees.view')) redirect('/app/hr');
  const tab: RotationTab = (TABS as readonly string[]).includes(sp.tab ?? '') ? (sp.tab as RotationTab) : 'todo', [projects, sites, rules] = await Promise.all([loadProjects(supabase), loadRotationSites(supabase), loadRotationRules(supabase)]);
  const site = rules.some((r) => r.project_id === sp.p) ? sp.p! : null, name = (id: string) => projects.of(id)?.name ?? '—', change = rights.has('hr.trips.change');
  const url = (o: Partial<Record<keyof SP, string | null>>) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ p: site, tab: tab === 'todo' ? null : tab, ...o })) if (v) u.set(k, v); const s = u.toString(); return s ? `${AT}?${s}` : AT; };
  const [people, person] = await Promise.all([rules.length ? loadRotationPeople(supabase, site, tab) : [], sp.id ? loadRotationPerson(supabase, sp.id) : null]);
  const all = sumSites(site ? sites.filter((s) => s.project_id === site) : sites), here = sites.filter((s) => !site || s.project_id === site).sort((a, b) => name(a.project_id).localeCompare(name(b.project_id), 'tr'));
  const count: Record<RotationTab, number | null> = { todo: tab === 'todo' ? people.length : null, away: all.away + all.late_back, next: all.planned + all.due, permit: all.permit_bad, all: all.people };
  return (
    <div>
      <PageTitle title={tx('Rotation and journeys home')} sub={tx('Who goes home when, with which ticket, and does the permit last until the way back')}>
        {site && <Link href={url({ p: null })} className="btn-ghost">← {tx('All sites')}</Link>}
        {change && <Link href={url({ rules: '1' })} scroll={false} className="btn-ghost"><Settings2 size={14} aria-hidden /> {tx('Rules of the sites')}</Link>}
      </PageTitle>
      {!rules.length ? <div className="p-4 sm:p-6"><Empty title={tx('No site has a rotation yet')} text={tx('Write for a site how many weeks people work there and how many days they spend at home.')} action={change ? <Link href={url({ rules: '1' })} className="btn-gold">{tx('Write the first rule')}</Link> : undefined} /></div> : (
        <div className="space-y-4 p-4 sm:p-6">
          <StatGrid>
            <Stat label={tx('Should be at home')} value={fmtNum(all.over, 0)} icon={Home} tone={all.over ? 'danger' : 'ok'} sub={all.late_back ? tx('{n} have not come back in time', { n: all.late_back }) : tx('their turn on site is over')} />
            <Stat label={tx('Ticket missing')} value={fmtNum(all.no_ticket, 0)} icon={Ticket} tone={all.no_ticket ? 'danger' : 'ok'} sub={tx('the journey is close')} />
            <Stat label={tx('Permit does not last')} value={fmtNum(all.permit_bad, 0)} icon={FileWarning} tone={all.permit_bad ? 'warn' : 'ok'} sub={tx('it runs out before or soon after the way back')} href={url({ tab: 'permit' })} />
            <Stat label={tx('Away today')} value={fmtNum(all.away + all.late_back, 0)} icon={PlaneTakeoff} sub={tx('of {n} people, {m} journeys planned', { n: fmtNum(all.people, 0), m: all.planned })} bar={all.people ? { v: all.away + all.late_back, max: all.people } : undefined} />
          </StatGrid>
          <Weeks sites={here} rules={rules} name={name} today={today} url={url} />
          <Section title={site ? name(site) : tx('People on rotation')} pad={false}>
            <StatusTabs cur={tab} href={(k) => url({ tab: k === 'todo' ? null : k })} tabs={TABS.map((k) => ({ k, l: TAB[k], n: count[k] }))} />
            <People {...{ list: people, tab, today, name, url, one: !!site }} />
          </Section>
        </div>)}
      {person && <Panel {...{ supabase, p: person, rule: rules.find((r) => r.project_id === person.project_id), today, name, change, close: url({ id: null }) }} />}
      {sp.rules && change && <Rules {...{ rules, projects: projects.live, close: url({}), edit: sp.s }} />}
    </div>);
}

/** Twelve bars per site: how many are away in each week, so that not half a crew leaves together. */
function Weeks({ sites, rules, name, today, url }: { sites: RotationSite[]; rules: RotationRule[]; name: (id: string) => string; today: string; url: (o: Partial<Record<keyof SP, string | null>>) => string }) {
  const days = weekDays(today), most = Math.max(4, ...sites.flatMap((s) => s.weeks)), grid = 'grid grid-cols-1 items-center gap-x-5 gap-y-2 lg:grid-cols-[minmax(0,240px)_minmax(0,1fr)_minmax(0,300px)]';
  return (
    <Section title={tx('Away in the next twelve weeks')} sub={tx('People at home in each week, from the journeys that are planned')} pad={false}>
      <div className={`${grid} hidden border-b border-border px-4 py-2 text-[11px] text-muted lg:grid`}><span>{tx('Site')}</span><span className="grid grid-cols-12 gap-1 text-center tabular-nums">{days.map((d) => <span key={d}>{fmtDay(d).slice(0, 5)}</span>)}</span><span>{tx('To arrange')}</span></div>
      <ul className="divide-y divide-border/60">{sites.map((s) => { const r = rules.find((x) => x.project_id === s.project_id); return (
        <li key={s.project_id} className={`${grid} px-4 py-3 text-[13px]`}>
          <Link href={url({ p: s.project_id })} className="min-w-0 hover:text-gold"><span className="block truncate font-medium">{name(s.project_id)}</span><span className="block truncate text-[12px] text-muted">{tx('{n} people', { n: fmtNum(s.people, 0) })}{r ? ` · ${tx('{w} weeks on site, {d} days home', { w: r.weeks_on, d: r.days_home })}` : ''}</span></Link>
          <span className="grid h-12 grid-cols-12 items-end gap-1" role="img" aria-label={tx('Away per week: {l}', { l: s.weeks.join(', ') })}>{s.weeks.map((n, i) => <span key={i} title={`${fmtDay(days[i])}: ${n}`} className="flex h-full flex-col justify-end text-center text-[11px] tabular-nums text-muted"><span>{n || ''}</span><span className={`block w-full rounded-t-sm ${n ? 'bg-gold' : 'bg-border'}`} style={{ height: `${n ? Math.max(6, (n / most) * 60) : 3}%` }} /></span>)}</span>
          <span className="flex flex-wrap gap-1.5">{s.over > 0 && <Pill tone="danger">{tx('{n} should be at home', { n: s.over })}</Pill>}{s.late_back > 0 && <Pill tone="danger">{tx('{n} not back', { n: s.late_back })}</Pill>}{s.no_ticket > 0 && <Pill tone="warn">{tx('{n} without a ticket', { n: s.no_ticket })}</Pill>}{s.permit_bad > 0 && <Pill tone="warn">{tx('{n} permits', { n: s.permit_bad })}</Pill>}{!s.over && !s.late_back && !s.no_ticket && !s.permit_bad && <Pill tone="ok">{tx('nothing open')}</Pill>}</span>
        </li>); })}</ul>
    </Section>);
}

function People({ list, tab, today, name, url, one }: { list: RotationPerson[]; tab: RotationTab; today: string; name: (id: string) => string; url: (o: Partial<Record<keyof SP, string | null>>) => string; one: boolean }) {
  if (!list.length) return <Empty compact title={tab === 'todo' ? tx('Everything is arranged') : tx('Nobody in this list')} />;
  return (
    <><div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Name')}</th><th className="hidden sm:table-cell">{tx('On site since')}</th><th className="hidden sm:table-cell">{tx('Home by')}</th><th className="hidden sm:table-cell">{tx('Journey')}</th><th className="hidden md:table-cell">{tx('Flight tickets')}</th><th className="hidden md:table-cell">{tx('Permit until')}</th><th>{tx('State')}</th></tr></thead>
      <tbody>{list.slice(0, MOST).map((p) => { const left = todo(p, today); return (
        <tr key={p.employee_id}><td><Link href={url({ id: p.employee_id })} scroll={false} className="font-medium hover:text-gold">{p.name}</Link><span className="block text-[12px] text-muted">{[p.title, one ? p.reg_no : name(p.project_id)].filter(Boolean).join(' · ')}</span><span className="block text-[12px] text-muted sm:hidden">{p.out_on ? `${fmtDay(p.out_on)} – ${fmtDay(p.back_on)}` : tx('home by {d}', { d: fmtDay(p.due_on) })}</span></td>
          <td className="hidden whitespace-nowrap tabular-nums sm:table-cell">{fmtDay(p.since)}</td><td className="hidden whitespace-nowrap tabular-nums sm:table-cell">{fmtDay(p.due_on)}</td><td className="hidden whitespace-nowrap tabular-nums sm:table-cell">{p.out_on ? `${fmtDay(p.out_on)} – ${fmtDay(p.back_on)}` : '—'}</td>
          <td className="hidden md:table-cell">{p.trip_id ? <span className={p.no_ticket ? 'text-danger' : ''}>{p.ticket_out && p.ticket_back ? tx('both bought') : p.ticket_out || p.ticket_back ? tx('one of two') : tx('none')}</span> : '—'}</td>
          <td className={`hidden whitespace-nowrap tabular-nums md:table-cell ${p.permit_bad ? 'text-danger' : ''}`}>{p.permit_id ? (p.permit_until ? fmtDay(p.permit_until) : tx('for good')) : '—'}{p.asked_on && <span className="block text-[12px] text-muted">{tx('asked {d}', { d: fmtDay(p.asked_on) })}</span>}</td>
          <td><Pill tone={ROTATION_TONE[p.state]}>{ROTATION_STATE[p.state]}</Pill>{left.length > 0 && <span className="mt-0.5 block text-[12px] text-danger">{left.join(' · ')}</span>}</td></tr>); })}</tbody></table></div>
      {list.length > MOST && <p className="border-t border-border px-4 py-2.5 text-[12px] text-muted">{tx('Showing the first {n} of {total}.', { n: MOST, total: list.length })}</p>}</>);
}

async function Panel({ supabase, p, rule, today, name, change, close }: { supabase: Awaited<ReturnType<typeof requireActive>>['supabase']; p: RotationPerson; rule?: RotationRule; today: string; name: (id: string) => string; change: boolean; close: string }) {
  const covers = change ? await loadCovers(supabase, p.project_id, p.title, p.employee_id) : [], start = firstDays(p, rule, today), out = p.out_on ?? start.out, back = p.back_on ?? start.back, left = todo(p, today), gone = p.state === 'away' || p.state === 'late_back';
  if (p.cover_id && !covers.some((c) => c.id === p.cover_id)) covers.unshift({ id: p.cover_id, name: p.cover ?? '—' });
  return (
    <SidePanel title={p.name} sub={[p.title, name(p.project_id), p.reg_no].filter(Boolean).join(' · ')} close={close} actions={<Pill tone={ROTATION_TONE[p.state]}>{ROTATION_STATE[p.state]}</Pill>}>
      <div className="space-y-5 text-[13px]">
        {left.length > 0 && <ul className="space-y-1 rounded-xl border border-danger/40 bg-danger/5 px-4 py-3">{left.map((t) => <li key={t}>{t}</li>)}</ul>}
        <p className="text-muted">{tx('On site since {a}; the turn of {w} weeks ends on {b}.', { a: fmtDay(p.since), w: rule?.weeks_on ?? 0, b: fmtDay(p.due_on) })}{!p.trip_id && p.leave_from ? ` ${tx('A leave from {a} to {b} is on the card ({s}).', { a: fmtDay(p.leave_from), b: fmtDay(p.leave_to), s: p.leave_status === 'approved' ? tx('approved') : tx('waiting for approval') })}` : ''}</p>
        {gone && change && <form action={tripBack} className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-canvas p-4"><input type="hidden" name="id" value={p.trip_id!} /><Field label={tx('Back on site on')} required><DateField name="returned_on" defaultValue={today} min={addDays(p.out_on!, 1)} max={today} required /></Field><button className="btn-gold">{tx('Is back')}</button></form>}
        {change ? (
          <form action={saveTrip} className="grid grid-cols-2 items-start gap-3" key={`${p.employee_id}-${p.trip_id ?? 'new'}-${p.out_on}-${p.back_on}`}>
            {p.trip_id && <input type="hidden" name="id" value={p.trip_id} />}<input type="hidden" name="employee" value={p.employee_id} />
            <p className="col-span-2 text-[14px] font-semibold">{p.trip_id ? tx('The journey') : tx('Plan the journey')}{!p.trip_id && start.leave && <span className="ms-2 text-[12px] font-normal text-muted">{tx('days taken from the leave')}</span>}</p>
            <Field label={tx('Leaves on')} required><DateField name="out" defaultValue={out} required /></Field><Field label={tx('Is back on')} required><DateField name="back" defaultValue={back} required /></Field>
            <Field label={tx('Ticket out')} hint={tx('Flight or booking no.')}><input name="ticket_out" maxLength={40} defaultValue={p.ticket_out ?? ''} className="input" /></Field><Field label={tx('Ticket back')}><input name="ticket_back" maxLength={40} defaultValue={p.ticket_back ?? ''} className="input" /></Field>
            <Field label={tx('Who does the job meanwhile')} wide hint={covers.length ? tx('People of this site with the same job') : tx('Nobody else on this site has the same job')}><PeopleSelect name="cover" list={covers} value={p.cover_id} /></Field>
            <Field label={tx('Note')} wide><input name="note" maxLength={300} defaultValue={p.note ?? ''} className="input" /></Field>
            <div className="col-span-2 flex flex-wrap gap-2"><button className={gone ? 'btn-ghost' : 'btn-gold'}>{tx('Save the journey')}</button>{p.trip_id && !gone && <ConfirmButton formAction={dropTrip} className="btn-ghost" title={tx('Call this journey off?')} message={tx('The person then stands in the list to arrange again.')} confirmLabel={tx('Call it off')}>{tx('Call it off')}</ConfirmButton>}</div>
          </form>) : p.out_on && <p>{fmtDay(p.out_on)} – {fmtDay(p.back_on)}</p>}
        {p.permit_id && <div className="space-y-3 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-3"><p className="text-[14px] font-semibold">{tx('Work permit')}</p><Pill tone={!p.permit_until ? 'ok' : p.permit_until < today ? 'danger' : p.permit_bad ? 'warn' : 'ok'}>{p.permit_until ? tx('until {d}', { d: fmtDay(p.permit_until) }) : tx('for good')}</Pill></div>
          <p className="text-muted">{lasts(p.permit_until, back, p.permit_days) ? tx('It lasts at least {n} days beyond the return on {d}.', { n: p.permit_days, d: fmtDay(back) }) : tx('On the return on {d} it has to last {n} more days: renew it before the journey.', { n: p.permit_days, d: fmtDay(back) })}</p>
          {change && <form action={saveRenewal} className="grid grid-cols-2 items-start gap-3" key={`permit-${p.employee_id}-${p.asked_on}-${p.expected_on}`}><input type="hidden" name="employee" value={p.employee_id} /><input type="hidden" name="paper" value={p.permit_id} />
            <Field label={tx('Asked at the office on')} required><DateField name="asked" defaultValue={p.asked_on ?? today} max={today} required /></Field><Field label={tx('Expected on')}><DateField name="expected" defaultValue={p.expected_on ?? ''} /></Field>
            <Field label={tx('Which office')}><input name="office" maxLength={160} defaultValue={p.office ?? ''} className="input" /></Field><Field label={tx('Their number')}><input name="ref" maxLength={60} defaultValue={p.ref ?? ''} className="input" /></Field>
            <div className="col-span-2"><button className="btn-ghost">{p.asked_on ? tx('Save the application') : tx('The renewal was asked for')}</button></div></form>}
          {change && <form action={saveRenewal} className="flex flex-wrap items-end gap-2" data-reset><input type="hidden" name="employee" value={p.employee_id} /><input type="hidden" name="paper" value={p.permit_id} /><Field label={tx('The new permit came, valid until')} required><DateField name="until" min={addDays(today, 1)} required /></Field><button className="btn-ghost">{tx('Put it on the card')}</button></form>}
        </div>}
        <Link href={`/app/hr?id=${p.employee_id}`} className="inline-block text-gold">{tx('Open the personnel card')}</Link>
      </div>
    </SidePanel>);
}

function Rules({ rules, projects, close, edit }: { rules: RotationRule[]; projects: { id: string; job_no: string; name: string }[]; close: string; edit?: string }) {
  const cur = rules.find((r) => r.project_id === edit), free = projects.filter((p) => !rules.some((r) => r.project_id === p.id)), name = (id: string) => projects.find((p) => p.id === id)?.name ?? '—';
  return (
    <SidePanel title={tx('Rules of the sites')} sub={tx('Only sites with a rule stand on this page')} close={close}>
      <div className="space-y-5">
        <Section title={tx('Rules')} n={rules.length} pad={false}>{rules.length ? <ul className="divide-y divide-border/60">{rules.map((r) => <li key={r.project_id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{name(r.project_id)}</span><span className="block text-[12px] text-muted">{tx('{w} weeks on site, {d} days home', { w: r.weeks_on, d: r.days_home })}</span></span><Link href={`${AT}?rules=1&s=${r.project_id}`} scroll={false} className="btn-ghost">{tx('Change')}</Link></li>)}</ul> : <Empty compact title={tx('No rule yet')} />}</Section>
        <form action={saveRotation} className="grid grid-cols-2 items-start gap-3 rounded-xl border border-border bg-canvas p-4" key={edit ?? 'new'} data-reset>
          <p className="col-span-2 text-[14px] font-semibold">{cur ? name(cur.project_id) : tx('A new site')}</p>
          {cur ? <input type="hidden" name="project_id" value={cur.project_id} /> : <Field label={tx('Site')} required wide><select name="project_id" required defaultValue={only(free)} className="input"><option value="">—</option>{free.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>}
          <Field label={tx('Weeks on site')} required><input name="weeks_on" inputMode="numeric" required defaultValue={numberInput(cur?.weeks_on)} className="input" /></Field><Field label={tx('Days at home')} required><input name="days_home" inputMode="numeric" required defaultValue={numberInput(cur?.days_home)} className="input" /></Field>
          <Field label={tx('Whom it counts for')} wide><select name="who" defaultValue={cur?.who ?? 'all'} className="input">{Object.entries(WHO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label={tx('Buy the ticket how many days before')}><input name="ticket_days" inputMode="numeric" defaultValue={numberInput(cur?.ticket_days ?? 21)} className="input" /></Field><Field label={tx('Days the permit must last after the return')}><input name="permit_days" inputMode="numeric" defaultValue={numberInput(cur?.permit_days ?? 60)} className="input" /></Field>
          <div className="col-span-2 flex flex-wrap gap-2"><button className="btn-gold">{tx('Save the rule')}</button>{cur && <><Link href={`${AT}?rules=1`} scroll={false} className="btn-ghost">{tx('A new site')}</Link><ConfirmButton formAction={dropRotation} unchecked className="btn-ghost" title={tx('Take this site off the page?')} message={tx('Journeys that are written stay on record.')} confirmLabel={tx('Take it off')}>{tx('Take it off')}</ConfirmButton></>}</div>
        </form>
      </div>
    </SidePanel>);
}
