import Link from 'next/link';
import { ClipboardList, DoorOpen, Handshake, UsersRound } from 'lucide-react';
import CopyText from '@/components/CopyText';
import DateField from '@/components/DateField';
import { Bar, Empty, Field, Pill, Section, SidePanel, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { loadProjects } from '@/lib/design-server';
import { loadVendors } from '@/lib/completions-server';
import { todayIst } from '@/lib/day';
import { addDays } from '@/lib/claims';
import { addMonths, monthLabel } from '@/lib/finance';
import { fmtDay, fmtNum, pctText } from '@/lib/format';
import { above, askNames, manState, oddDays, STATE, STATE_ORDER, STATE_TONE, type ManMonth } from '@/lib/man-days';
import { loadClaim, loadManDays, loadManMonths } from '@/lib/man-days-server';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { ProjectPick } from '../../contracts/parts';
import { saveClaim, saveGate } from './actions';

type SP = { p?: string; m?: string; s?: string; v?: string; gate?: string; d?: string };
type Client = Awaited<ReturnType<typeof requireActive>>['supabase'];
const AT = '/app/site/man-days', DAY = /^\d{4}-\d{2}-\d{2}$/, OWN = 'own';
const sign = (x: number | null) => (x === null ? '' : Math.abs(x) < 0.005 ? pctText('0') : `${x > 0 ? '+' : '−'}${pctText(fmtNum(Math.abs(x) * 100, 0))}`);

/** Four people count the same day: the foreman, the guard, the cook and the firm. Before a month is paid the four figures stand side by side. */
export default async function ManDaysPage(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), now = today.slice(0, 7), months = Array.from({ length: 6 }, (_, i) => addMonths(now, -i)), month = months.includes(sp.m ?? '') ? sp.m! : today.slice(8) < '11' ? months[1] : now;
  const [projects, vendors, rights, seen] = await Promise.all([loadProjects(supabase), loadVendors(supabase), loadRights(supabase, 'saha'), loadManMonths(supabase, months[5])]);
  const project = projects.of(sp.p), can = rights.has('saha.man_days.change'), firm = (v: string | null) => (v ? vendors.name(v) ?? '—' : tx('Our own people'));
  const url = (o: Partial<SP>) => { const u = new URLSearchParams(Object.entries({ p: sp.p, m: sp.m, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return u ? `${AT}?${u}` : AT; };
  const mine = seen.filter((m) => !project || m.project_id === project.id), rows = mine.filter((m) => m.month === month).map((m) => ({ ...m, st: manState(m) })).sort((a, b) => +(a.vendor_id === null) - +(b.vendor_id === null) || STATE_ORDER.indexOf(a.st) - STATE_ORDER.indexOf(b.st) || b.sheet - a.sheet || a.project_id.localeCompare(b.project_id));
  const firms = rows.filter((r) => r.vendor_id), sum = (list: ManMonth[], k: 'sheet' | 'claim' | 'gate' | 'sheet_gate' | 'agreed') => list.reduce((a, r) => a + (r[k] ?? 0), 0), asked = firms.filter((r) => r.claim !== null), more = sum(asked, 'claim') - sum(asked, 'sheet'), waits = (m: ManMonth) => m.vendor_id !== null && m.claim !== null && m.agreed === null && manState(m) !== 'fits', open = rows.filter(waits), older = mine.filter((m) => m.month < month && waits(m)), counted = rows.filter((r) => r.gate !== null), door = above(sum(counted, 'gate'), sum(counted, 'sheet_gate'));
  const sel = sp.s ? rows.find((r) => r.project_id === sp.s && (r.vendor_id ?? OWN) === (sp.v ?? OWN)) : undefined;
  return (
    <div>
      <PageTitle title={tx('Man-days, counted four ways')} sub={tx('Timesheet, gate book, lunches and the firm\'s own list, side by side')}>
        <ProjectPick list={projects.live} cur={project?.id}><select name="m" defaultValue={month} aria-label={tx('Month')} className="input !w-40">{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></ProjectPick>
        {can && <Link href={url({ gate: '1' })} scroll={false} className="btn-gold">{tx('Write the gate book')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Firms on our timesheets')} value={fmtNum(sum(firms, 'sheet'), 0)} icon={ClipboardList} sub={tx('man-days of {n} firms on {m} sites', { n: new Set(firms.map((r) => r.vendor_id)).size, m: new Set(firms.map((r) => r.project_id)).size })} />
          <Stat label={tx('The firms ask for')} value={asked.length ? fmtNum(sum(asked, 'claim'), 0) : '—'} icon={UsersRound} tone={more >= 1 ? 'danger' : undefined} sub={!asked.length ? tx('no list has come yet') : more >= 1 ? tx('{n} more than our timesheets for the same firms', { n: fmtNum(more, 0) }) : tx('no more than on our timesheets')} />
          <Stat label={tx('To settle')} value={open.length} icon={Handshake} tone={open.length || older.length ? 'warn' : 'ok'} sub={older.length ? tx('and {n} from {m}', { n: older.length, m: monthLabel(older.reduce((a, r) => (r.month > a ? r.month : a), '')) }) : tx('{a} of {b} firms sent their list', { a: asked.length, b: firms.length })} href={older.length ? url({ m: older.reduce((a, r) => (r.month > a ? r.month : a), '') }) : undefined} />
          <Stat label={tx('Gate against timesheet')} value={door === null ? '—' : sign(door)} icon={DoorOpen} tone={door !== null && Math.abs(door) > 0.05 ? 'warn' : undefined} sub={door === null ? tx('nobody wrote the gate book') : tx('on the days with both figures')} />
        </StatGrid>
        <Section title={tx('Firms in {m}', { m: monthLabel(month) })} sub={tx('The small figure tells how far a source lies above or below the timesheet of the same days')} n={rows.length} pad={false}>
          {rows.length ? <Rows {...{ rows, firm, site: (id: string) => projects.of(id)?.name ?? '—', url, cur: sel }} /> : <Empty title={tx('No timesheets in this month')} text={tx('The timesheets come from the daily report of the site.')} />}
        </Section>
      </div>
      {sel && <Panel {...{ supabase, sel, firm: firm(sel.vendor_id), site: projects.of(sel.project_id)?.name ?? '—', can, today, history: mine.filter((m) => m.project_id === sel.project_id && m.vendor_id === sel.vendor_id).sort((a, b) => b.month.localeCompare(a.month)), here: url({ s: sel.project_id, v: sel.vendor_id ?? OWN }), close: url({}) }} />}
      {sp.gate && can && !sel && <Gate {...{ supabase, projects, site: project?.id ?? projects.live[0]?.id, day: sp.d && DAY.test(sp.d) && sp.d <= today ? sp.d : today, today, seen, firm, sp, url }} />}
    </div>);
}

type Row = ManMonth & { st: ReturnType<typeof manState> };
function Rows({ rows, firm, site, url, cur }: { rows: Row[]; firm: (v: string | null) => string; site: (id: string) => string; url: (o: Partial<SP>) => string; cur?: Row }) {
  const num = 'text-end tabular-nums whitespace-nowrap', side = `hidden md:table-cell ${num}`, small = (x: number | null, bad: boolean) => <span className={`block text-[12px] ${bad ? 'text-danger' : 'text-muted'}`}>{sign(x)}</span>;
  return (
    <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Firm')}</th><th className="text-end">{tx('Timesheet')}</th><th className="hidden text-end md:table-cell">{tx('Gate book')}</th><th className="hidden text-end md:table-cell">{tx('Lunches')}</th><th className="hidden text-end md:table-cell">{tx('The firm\'s list')}</th><th className="hidden text-end md:table-cell">{tx('Settled at')}</th><th className="hidden md:table-cell">{tx('State')}</th></tr></thead>
      <tbody>{rows.map((r) => { const gate = above(r.gate, r.sheet_gate), lunch = above(r.lunch, r.sheet_lunch), ask = above(r.claim, r.sheet), on = cur === r, pill = <Pill tone={STATE_TONE[r.st]}>{STATE[r.st]}</Pill>; return (
        <tr key={`${r.project_id}${r.vendor_id}`} className={on ? 'bg-gold/10' : ''}><td><Link href={url({ s: r.project_id, v: r.vendor_id ?? OWN })} scroll={false} className="hover:text-gold"><span className="block font-medium">{firm(r.vendor_id)}</span><span className="block text-[12px] text-muted">{site(r.project_id)}</span></Link>{r.vendor_id && <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted md:hidden">{pill}{r.claim !== null && r.agreed === null && tx('The firm\'s list: {n}', { n: fmtNum(r.claim, 0) })}</span>}</td>
          <td className={`${num} font-semibold`}>{fmtNum(r.sheet, 0)}<span className="block text-[12px] font-normal text-muted">{tx('{n} days', { n: r.days })}</span></td>
          <td className={side}>{r.gate === null ? <span className="text-muted">—</span> : <>{fmtNum(r.gate, 0)}{small(gate, Math.abs(gate ?? 0) > 0.05)}</>}</td>
          <td className={side}>{r.lunch === null ? <span className="text-muted">—</span> : <>{fmtNum(r.lunch, 0)}{small(lunch, (lunch ?? 0) > 0.15)}</>}</td>
          <td className={side}>{r.claim === null ? <span className="text-muted">—</span> : <>{fmtNum(r.claim, 0)}{small(ask, r.st === 'more')}</>}</td>
          <td className={side}>{r.agreed === null ? <span className="text-muted">—</span> : fmtNum(r.agreed, 0)}</td>
          <td className="hidden md:table-cell">{r.vendor_id || r.st === 'gate' || r.st === 'eaten' ? pill : ''}</td></tr>); })}</tbody></table></div>);
}

async function Panel({ supabase, sel, firm, site, can, today, history, here, close }: { supabase: Client; sel: Row; firm: string; site: string; can: boolean; today: string; history: ManMonth[]; here: string; close: string }) {
  const from = `${sel.month}-01`, end = addDays(`${addMonths(sel.month, 1)}-01`, -1), to = end < today ? end : today, [all, claim] = await Promise.all([loadManDays(supabase, sel.project_id, from, to), sel.vendor_id ? loadClaim(supabase, sel.project_id, sel.vendor_id, sel.month) : null]);
  const days = all.filter((d) => d.vendor_id === sel.vendor_id), odd = oddDays(days), most = Math.max(sel.sheet, sel.gate ?? 0, sel.lunch ?? 0, sel.claim ?? 0, 1), full = (n: number | null, d: number) => (n !== null && d < sel.days ? tx('{n} of {m} days', { n: d, m: sel.days }) : null);
  const bars: [string, number | null, string | null, 'gold' | 'info' | 'warn' | 'danger'][] = [[tx('Timesheet'), sel.sheet, null, 'gold'], [tx('Gate book'), sel.gate, full(sel.gate, sel.gate_days), 'info'], [tx('Lunches'), sel.lunch, null, 'info'], ...(sel.vendor_id ? [[tx('The firm\'s list'), sel.claim, null, sel.st === 'more' ? 'danger' : 'info'] as [string, number | null, string | null, 'danger' | 'info']] : [])];
  return (
    <SidePanel title={firm} sub={`${site} · ${monthLabel(sel.month)}`} close={close}>
      <div className="space-y-5">
        {(sel.vendor_id || sel.st === 'gate' || sel.st === 'eaten') && <Pill tone={STATE_TONE[sel.st]}>{STATE[sel.st]}</Pill>}
        <div className="space-y-2.5">{bars.map(([l, n, note, tone]) => <div key={l} className="grid grid-cols-[110px_minmax(0,1fr)_70px] items-center gap-3 text-[13px]"><span>{l}{note && <span className="block text-[12px] text-muted">{note}</span>}</span>{n === null ? <span className="text-[12px] text-muted">{tx('not written')}</span> : <Bar value={n} max={most} tone={tone} h={8} />}<span className="text-end font-medium tabular-nums">{n === null ? '' : fmtNum(n, 0)}</span></div>)}</div>
        {sel.vendor_id && can && <form action={saveClaim} key={`${here}${claim?.man_days}${claim?.agreed}`} data-reset className="grid items-start gap-3 sm:grid-cols-2">
          <input type="hidden" name="project" value={sel.project_id} /><input type="hidden" name="vendor" value={sel.vendor_id} /><input type="hidden" name="month" value={sel.month} /><input type="hidden" name="back" value={here} />
          <Field label={tx('Man-days on the firm\'s list')}><input name="man_days" inputMode="decimal" defaultValue={numberInput(claim?.man_days)} className="input text-end" /></Field>
          <Field label={tx('Number of the list')}><input name="ref" maxLength={60} defaultValue={claim?.ref ?? ''} className="input" /></Field>
          <Field label={tx('We settle at')} hint={tx('Our timesheets: {n}', { n: fmtNum(sel.sheet, 0) })}><input name="agreed" inputMode="decimal" defaultValue={numberInput(claim?.agreed)} className="input text-end" /></Field>
          <Field label={tx('Why')} hint={tx('If it is not the figure of the timesheet')}><input name="why" maxLength={300} defaultValue={claim?.why ?? ''} className="input" /></Field>
          <div className="sm:col-span-2"><button className="btn-gold">{tx('Save')}</button></div></form>}
        {!can && claim && <p className="text-[13px]">{claim.agreed === null ? tx('Not settled yet.') : tx('Settled at {n} man-days.', { n: fmtNum(claim.agreed, 1) })} {claim.why}</p>}
        <Section title={tx('Day by day')} sub={odd.length ? tx('{n} days on which gate and timesheet lie apart are marked', { n: odd.length }) : sel.gate_days ? tx('gate and timesheet agree on every day') : tx('the gate book is still empty')} pad={false}>
          <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Day')}</th><th className="text-end">{tx('Timesheet')}</th><th className="text-end">{tx('Gate')}</th><th className="text-end">{tx('Lunch')}</th></tr></thead>
            <tbody>{days.map((d) => { const bad = odd.some((o) => o.day === d.day); return <tr key={d.day} className={bad ? 'bg-danger/10' : ''}><td className="whitespace-nowrap">{fmtDay(d.day)}</td><td className="text-end tabular-nums">{d.sheet ?? '—'}</td><td className={`text-end tabular-nums ${bad ? 'font-semibold text-danger' : ''}`}>{d.gate ?? '—'}</td><td className="text-end tabular-nums">{d.lunch ?? '—'}</td></tr>; })}</tbody></table></div></Section>
        {history.length > 1 && sel.vendor_id && <Section title={tx('Other months')} pad={false}><div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Month')}</th><th className="text-end">{tx('Timesheet')}</th><th className="text-end">{tx('The firm\'s list')}</th><th className="text-end">{tx('Settled at')}</th></tr></thead>
          <tbody>{history.filter((h) => h.month !== sel.month).map((h) => <tr key={h.month}><td>{monthLabel(h.month)}</td><td className="text-end tabular-nums">{fmtNum(h.sheet, 0)}</td><td className="text-end tabular-nums">{h.claim === null ? '—' : fmtNum(h.claim, 0)}</td><td className="text-end tabular-nums">{h.agreed === null ? '—' : fmtNum(h.agreed, 0)}</td></tr>)}</tbody></table></div></Section>}
        {sel.vendor_id && !['agreed', 'fits'].includes(sel.st) && <CopyText text={askNames({ firm, site, month: monthLabel(sel.month), m: sel, odd })} label={tx('Copy a letter to the firm')} />}
      </div></SidePanel>);
}

/** The guard counts on his own: the figure of the timesheet is not shown here. */
async function Gate({ supabase, projects, site, day, today, seen, firm, sp, url }: { supabase: Client; projects: Awaited<ReturnType<typeof loadProjects>>; site?: string; day: string; today: string; seen: ManMonth[]; firm: (v: string | null) => string; sp: SP; url: (o: Partial<SP>) => string }) {
  if (!site) return null;
  const since = addMonths(day.slice(0, 7), -1), have = (await loadManDays(supabase, site, day, day)).filter((d) => d.gate !== null), firms = [...new Set([...seen.filter((m) => m.project_id === site && m.month >= since).map((m) => m.vendor_id), ...have.map((d) => d.vendor_id), null])].sort((a, b) => +(a !== null) - +(b !== null) || firm(a).localeCompare(firm(b), 'tr'));
  return (
    <SidePanel title={tx('Gate book')} sub={`${projects.of(site)?.name ?? ''} · ${fmtDay(day)}`} close={url({})}>
      <div className="space-y-5">
        <form className="flex flex-wrap items-center gap-2" data-nodraft><input type="hidden" name="gate" value="1" />{sp.m && <input type="hidden" name="m" value={sp.m} />}
          <select name="p" defaultValue={site} aria-label={tx('Project')} className="input !w-56">{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select><DateField name="d" defaultValue={day} max={today} aria-label={tx('Day')} className="input !w-36" /><button className="btn-ghost">{tx('Show')}</button></form>
        <form action={saveGate} key={`${site}${day}${have.length}`} className="space-y-3"><input type="hidden" name="project" value={site} /><input type="hidden" name="day" value={day} /><input type="hidden" name="back" value={url({ gate: '1', d: day })} />
          <p className="text-[13px] text-muted">{tx('How many people came through the gate, firm by firm. The timesheet is not shown here, so that the two counts stay apart.')}</p>
          <ul className="divide-y divide-border/60">{firms.map((v) => { const k = v ?? OWN; return <li key={k} className="grid grid-cols-[minmax(0,1fr)_100px] items-center gap-3 py-2 text-[13px]"><input type="hidden" name="firm" value={k} /><label htmlFor={`n_${k}`} className="truncate">{firm(v)}</label><input id={`n_${k}`} name={`n_${k}`} inputMode="numeric" defaultValue={numberInput(have.find((d) => d.vendor_id === v)?.gate)} className="input text-end" /></li>; })}</ul>
          <button className="btn-gold">{tx('Save the day')}</button></form>
      </div></SidePanel>);
}
