import Link from 'next/link';
import { BookOpenCheck, CalendarDays, HandCoins, Hourglass } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { loadProjects } from '@/lib/design-server';
import { todayIst } from '@/lib/day';
import { fmtDay, fmtMoney, fmtNum } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { booksFit, missing, owed, service, sumBurden, type BurdenSite } from '@/lib/severance';
import { loadBurden, loadBurdenPeople, loadCeiling, loadDraft } from '@/lib/severance-server';
import { tx } from '@/lib/tx';
import { PayNav } from '../nav';
import { bookSeverance } from './actions';

type SP = { p?: string; d?: string };
const AT = '/app/payroll/severance', DAY = /^\d{4}-\d{2}-\d{2}$/, tl = (v: number) => `${fmtNum(v, 0)} TRY`;

/** Every month a person works, the company owes a little more. It is due on the day the job ends, all at once. */
export default async function SeverancePage({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), today = todayIst(), day = sp.d && DAY.test(sp.d) && sp.d <= today ? sp.d : today, [rights, acc] = await Promise.all([loadRights(supabase, 'payroll'), loadRights(supabase, 'acc')]);
  const head = <><PageHead title={tx('What we owe our people')} kicker={tx('Türkiye · severance, notice and unused leave, as if everybody left on this day')} /><PayNav at={AT} /></>;
  if (!rights.has('payroll.runs.view') && !acc.has('acc.journal.post')) return <div>{head}<div className="p-4 sm:p-6"><div className="card"><Empty title={tx('You cannot see the payroll')} text={tx('This page needs the right to see the payroll periods or to post vouchers.')} /></div></div></div>;
  const [sites, projects, ceiling, draft] = await Promise.all([loadBurden(supabase, day), loadProjects(supabase), loadCeiling(supabase, day), acc.has('acc.journal.post') ? loadDraft(supabase) : null]);
  const all = sumBurden(sites), gap = missing(all), fits = booksFit(all), name = (id: string | null) => (id ? projects.of(id)?.name ?? '—' : tx('Head office')), site = sp.p === 'office' ? null : projects.of(sp.p)?.id, open = sp.p === 'office' || !!site;
  const rows = sites.filter((s) => s.people || s.booked).sort((a, b) => owed(b) - owed(a)), url = (p?: string) => { const u = new URLSearchParams(); if (p) u.set('p', p); if (day !== today) u.set('d', day); const s = u.toString(); return s ? `${AT}?${s}` : AT; };
  return (
    <div>{head}
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex flex-wrap items-center gap-2" data-nodraft>{sp.p && <input type="hidden" name="p" value={sp.p} />}<DateField name="d" defaultValue={day} max={today} aria-label={tx('Day')} className="input !w-36" /><button className="btn-ghost">{tx('Show')}</button>
          <span className="text-[12px] text-muted">{ceiling && tx('One year of service counts one month of gross pay, at most {n} TRY since {d}.', { n: fmtMoney(ceiling.top), d: fmtDay(ceiling.from) })}</span></form>
        <StatGrid>
          <Stat label={tx('Severance earned so far')} value={tl(all.severance)} icon={HandCoins} sub={tx('{n} people, {m} of them at the ceiling', { n: fmtNum(all.people, 0), m: fmtNum(all.capped, 0) })} />
          <Stat label={tx('In the books')} value={tl(all.booked)} icon={BookOpenCheck} tone={fits ? 'ok' : 'warn'} bar={all.severance > 0 ? { v: Math.max(0, Math.min(all.booked, all.severance)), max: all.severance } : undefined} sub={fits ? tx('agrees with the calculation') : gap > 0 ? tx('{n} TRY are missing', { n: fmtNum(gap, 0) }) : tx('{n} TRY too much', { n: fmtNum(-gap, 0) })} />
          <Stat label={tx('Unused leave')} value={tl(all.leave_pay)} icon={CalendarDays} sub={tx('{n} days, with the premiums of the employer', { n: fmtNum(all.leave_days, 0) })} />
          <Stat label={tx('Completes a year in 60 days')} value={fmtNum(all.soon, 0)} icon={Hourglass} tone={all.soon ? 'warn' : undefined} sub={tx('severance is due from the first full year on')} />
        </StatGrid>
        {draft && <p className="card flex flex-wrap items-center gap-3 p-4 text-[13px]"><span className="min-w-0 basis-full sm:flex-1 sm:basis-0">{tx('The draft voucher {n} of {d} waits for the accountant. A new one can be written when it is posted or deleted.', { n: draft.number, d: fmtDay(draft.entry_date) })}</span><Link href={`/app/accounting/entries/${draft.id}`} className="btn-ghost">{tx('Open the voucher')}</Link></p>}
        {!fits && !draft && acc.has('acc.journal.post') && <form action={bookSeverance} className="card flex flex-wrap items-center gap-3 p-4 text-[13px]"><input type="hidden" name="day" value={day} /><span className="min-w-0 basis-full sm:flex-1 sm:basis-0">{gap > 0 ? tx('The books hold {n} TRY less than was earned by {d}. A draft voucher brings them together; it counts when it is posted.', { n: fmtNum(gap, 0), d: fmtDay(day) }) : tx('The books hold {n} TRY more than was earned by {d}. A draft voucher brings them together; it counts when it is posted.', { n: fmtNum(-gap, 0), d: fmtDay(day) })}</span>
          <ConfirmButton className="btn-gold" title={tx('Write the draft voucher?')} message={tx('One pair of lines per project on the provision account 472. Nothing counts before the accountant posts it.')} confirmLabel={tx('Write the draft')}>{tx('Write the draft voucher')}</ConfirmButton></form>}
        <Section title={tx('By project')} sub={tx('The highest amount first. The last column: severance on the day the contract ends, if everybody stays.')} pad={false}><Sites {...{ rows, name, url, all, cur: open ? sp.p! : null }} /></Section>
        {open && <People {...{ supabase, site: site ?? null, day, name, can: rights.has('payroll.pay.view'), close: url() }} />}
        <p className="text-[12px] text-muted">{tx('Calculated by Turkish labour law for every person on the payroll. Abroad the local law may ask for more or for less: let your adviser confirm it before you put it into a report.')}{all.no_pay > 0 && <> {tx('{n} people have no salary card and are not counted.', { n: fmtNum(all.no_pay, 0) })} <Link href="/app/payroll/employees" className="text-gold">{tx('Salary cards')}</Link></>}</p>
      </div>
    </div>);
}

function Sites({ rows, name, url, all, cur }: { rows: BurdenSite[]; name: (id: string | null) => string; url: (p?: string) => string; all: BurdenSite; cur: string | null }) {
  if (!rows.length) return <Empty compact title={tx('Nobody has a salary card yet')} />;
  const num = 'text-end tabular-nums whitespace-nowrap', wide = `hidden md:table-cell ${num}`, line = (s: BurdenSite) => <>
    <td className={wide}>{fmtNum(s.people, 0)}</td><td className={wide}>{fmtNum(s.severance, 0)}</td><td className={wide}>{fmtNum(s.notice, 0)}</td><td className={wide}>{fmtNum(s.leave_pay, 0)}<span className="block text-[12px] text-muted">{tx('{n} days', { n: fmtNum(s.leave_days, 0) })}</span></td>
    <td className={`${num} font-semibold`}>{fmtNum(owed(s), 0)}<span className="block text-[12px] font-normal text-muted md:hidden">{tx('{n} people', { n: fmtNum(s.people, 0) })}</span></td>
    <td className={wide}>{booksFit(s) ? <Pill tone="ok">{tx('agrees')}</Pill> : <><span>{fmtNum(s.booked, 0)}</span><span className="block text-[12px] text-danger">{missing(s) > 0 ? tx('{n} missing', { n: fmtNum(missing(s), 0) }) : tx('{n} too much', { n: fmtNum(-missing(s), 0) })}</span></>}</td></>;
  return (
    <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Project')}</th><th className="hidden text-end md:table-cell">{tx('People')}</th><th className="hidden text-end md:table-cell">{tx('Severance')}</th><th className="hidden text-end md:table-cell">{tx('Notice')}</th><th className="hidden text-end md:table-cell">{tx('Unused leave')}</th><th className="text-end">{tx('Together, TRY')}</th><th className="hidden text-end md:table-cell">{tx('In the books')}</th><th className="hidden text-end lg:table-cell">{tx('When the job ends')}</th></tr></thead>
      <tbody>{rows.map((s) => { const k = s.project_id ?? 'office'; return <tr key={k} className={cur === k ? 'bg-gold/10' : ''}><td><Link href={cur === k ? url() : url(k)} scroll={false} className="font-medium hover:text-gold">{name(s.project_id)}</Link></td>{line(s)}<td className={`hidden lg:table-cell ${num}`}>{s.end_on && s.at_end ? <>{fmtNum(s.at_end, 0)}<span className="block text-[12px] text-muted">{fmtDay(s.end_on)}</span></> : '—'}</td></tr>; })}
        <tr className="border-t border-border font-semibold"><td>{tx('Together')}</td>{line(all)}<td className={`hidden lg:table-cell ${num}`}>{fmtNum(all.at_end ?? 0, 0)}</td></tr></tbody></table></div>);
}

async function People({ supabase, site, day, name, can, close }: { supabase: Awaited<ReturnType<typeof requireActive>>['supabase']; site: string | null; day: string; name: (id: string | null) => string; can: boolean; close: string }) {
  const MOST = 200, action = <Link href={close} scroll={false} className="text-[12px] text-gold">{tx('Close')}</Link>;
  if (!can) return <Section title={name(site)} action={action}><p className="text-[13px] text-muted">{tx('The pay of single people is only shown to those who may see salary cards.')} <Link href="/app/why?p=payroll.pay.view&m=payroll" className="text-gold">{tx('Who can?')}</Link></p></Section>;
  const list = await loadBurdenPeople(supabase, site, day), num = 'text-end tabular-nums whitespace-nowrap';
  return (
    <Section title={name(site)} n={list.length} sub={list.length > MOST ? tx('Showing the first {n} of {total}.', { n: MOST, total: list.length }) : tx('The highest amount first')} action={action} pad={false}>
      <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Name')}</th><th className="hidden md:table-cell">{tx('Works here for')}</th><th className="hidden text-end md:table-cell">{tx('Gross pay')}</th><th className="hidden text-end md:table-cell">{tx('Severance')}</th><th className="hidden text-end md:table-cell">{tx('Notice')}</th><th className="hidden text-end md:table-cell">{tx('Unused leave')}</th><th className="text-end">{tx('Together, TRY')}</th></tr></thead>
        <tbody>{list.slice(0, MOST).map((p) => { const s = service(p.days); return <tr key={p.employee_id}><td><Link href={`/app/hr?id=${p.employee_id}`} className="font-medium hover:text-gold">{p.name}</Link><span className="block text-[12px] text-muted">{[p.title, p.reg_no].filter(Boolean).join(' · ')}</span></td>
          <td className="hidden whitespace-nowrap md:table-cell">{tx('{y} y {m} m', { y: s.years, m: s.months })}<span className="block text-[12px] text-muted">{fmtDay(p.start_date)}</span></td>
          <td className={`hidden md:table-cell ${num}`}>{fmtNum(p.gross, 0)}{p.capped && <span className="block text-[12px] text-muted">{tx('above the ceiling')}</span>}</td>
          <td className={`hidden md:table-cell ${num}`}>{p.severance ? fmtNum(p.severance, 0) : <span className="text-muted">{tx('none before one year')}</span>}</td>
          <td className={`hidden md:table-cell ${num}`}>{fmtNum(p.notice, 0)}<span className="block text-[12px] text-muted">{tx('{n} weeks', { n: p.notice_weeks })}</span></td>
          <td className={`hidden md:table-cell ${num}`}>{fmtNum(p.leave_pay, 0)}<span className="block text-[12px] text-muted">{tx('{n} days', { n: fmtNum(p.leave_days, 1) })}</span></td>
          <td className={`${num} font-semibold`}>{fmtNum(owed(p), 0)}</td></tr>; })}</tbody></table></div>
    </Section>);
}
