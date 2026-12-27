import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CalendarClock, FileWarning, FileX2, Users } from 'lucide-react';
import DateField from '@/components/DateField';
import { Empty, Field, Pill, Section, Stat, StatGrid } from '@/components/ui';
import { addMonths } from '@/lib/completions';
import { fmtDay, fmtNum } from '@/lib/format';
import { documentsDue } from '@/lib/hr-documents';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/day';
import { tx, uiLocale } from '@/lib/tx';
import SelectAll from '../../dcc/SelectAll';
import { PageTitle } from '../../supply-chain/PageTitle';
import { renewDocuments } from '../actions';

type Doc = { name: string; expired: number; soon: number };
type Overview = { active: number; units: { name: string | null; n: number }[]; months: { month: number; hired: number; left: number }[]; documents: Doc[]; leaves: number; leaves_started: number };
const SHOW = 200;

/** People centre: documents that ran out, pending leave, who came and left, where employees are. ?d=<document> lists the people to renew, &p=<project> only those of one project. */
export default async function PeopleCentre(props: { searchParams: Promise<{ d?: string; p?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const rights = await loadRights(supabase, 'hr'), canRenew = rights.has('hr.employees.change');
  if (!rights.has('hr.employees.view')) redirect('/app/hr'); // without the permission everyone sees only their own card there
  const { data, error } = await supabase.rpc('hr_people_overview');
  if (error) throw new Error(error.message);
  const D = data as Overview, today = todayIst(), sum = (k: 'expired' | 'soon') => D.documents.reduce((a, d) => a + d[k], 0);
  const doc = D.documents.find((d) => d.name === sp.d);
  const [all, { data: months }] = await Promise.all([doc ? renewals(supabase, doc.name) : [], doc && canRenew ? supabase.rpc('hr_document_months', { p_name: doc.name }) : { data: null }]);
  const sites = [...new Map(all.map((p) => [p.site?.id ?? '', p.site?.name ?? tx('No project')]))].map(([id, name]) => ({ id: id || 'none', name, n: all.filter((p) => (p.site?.id ?? '') === id).length })).sort((a, b) => Number(a.id === 'none') - Number(b.id === 'none') || a.name.localeCompare(b.name, uiLocale(), { numeric: true }));
  const list = sites.some((s) => s.id === sp.p) ? all.filter((p) => (p.site?.id ?? 'none') === sp.p) : all;
  const most = Math.max(1, ...D.documents.map((d) => d.expired + d.soon)), top = Math.max(1, ...D.units.map((u) => u.n)), peak = Math.max(1, ...D.months.flatMap((m) => [m.hired, m.left]));
  const month = (m: number) => new Date(Date.UTC(Number(today.slice(0, 4)), m - 1, 1)).toLocaleDateString(uiLocale(), { month: 'short', timeZone: 'UTC' });
  return (
    <div>
      <PageTitle title={tx('People centre')} sub={tx('Who is where, whose document is running out, what is waiting')}>
        <Link href="/app/hr" className="btn-ghost">{tx('Employee list')}</Link>
        <Link href="/app/hr/holidays" className="btn-ghost">{tx('Public holidays')}</Link>
      </PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid cols={4}>
          <Stat label={tx('Employees')} value={fmtNum(D.active, 0)} sub={tx('working today')} icon={Users} href="/app/hr" />
          <Stat label={tx('Expired documents')} value={fmtNum(sum('expired'), 0)} sub={tx('may keep people from working on site')} tone={sum('expired') ? 'danger' : 'ok'} icon={FileX2} />
          <Stat label={tx('Running out within 30 days')} value={fmtNum(sum('soon'), 0)} sub={tx('renewal should start now')} tone={sum('soon') ? 'warn' : 'ok'} icon={FileWarning} />
          <Stat label={tx('Leave requests waiting')} value={fmtNum(D.leaves, 0)} sub={tx('{n} of them have already started', { n: D.leaves_started })} tone={D.leaves_started ? 'warn' : undefined} icon={CalendarClock} href="/app/hr?durum=pending" />
        </StatGrid>
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-5">
            <Section title={tx('Employee documents')} sub={tx('Choose a document to see whose it is and to renew them together.')} action={<Link href="/app/hr/training" className="text-[12px] text-gold">{tx('Training table')}</Link>} pad={false}>
              {!D.documents.length ? <Empty compact title={tx('No document has expired or runs out within 30 days')} /> : (
                <div className="overflow-x-auto"><table className="tbl min-w-full">
                  <thead><tr><th>{tx('Document')}</th><th className="whitespace-nowrap !text-end">{tx('Run out')}</th><th className="whitespace-nowrap !text-end">{tx('30 days')}</th><th className="hidden w-[34%] sm:table-cell"><span className="sr-only">{tx('Share')}</span></th></tr></thead>
                  <tbody>{D.documents.map((d) => (
                    <tr key={d.name} className={d === doc ? 'bg-gold/10' : ''}>
                      <td><Link href={`?d=${encodeURIComponent(d.name)}`} scroll={false} aria-current={d === doc ? 'true' : undefined} className="block py-1 font-medium hover:text-gold">{d.name}</Link></td>
                      <td className="num text-end font-semibold text-danger">{d.expired}</td><td className="num text-end text-warn">{d.soon}</td>
                      <td className="hidden sm:table-cell"><span className="track flex h-2.5 overflow-hidden rounded-full" aria-hidden><i className="bg-danger" style={{ width: `${(d.expired / most) * 100}%` }} /><i className="bg-warn/60" style={{ width: `${(d.soon / most) * 100}%` }} /></span></td>
                    </tr>))}</tbody>
                </table></div>)}
            </Section>
            {doc && (
              <Section title={tx('To renew: {d}', { d: doc.name })} sub={list.length > SHOW ? tx('Showing the first {n} of {total}.', { n: SHOW, total: list.length }) : tx('{n} people, longest overdue first', { n: list.length })} action={<Link href="?" scroll={false} className="text-[12px] text-gold">{tx('Close')}</Link>} pad={false}>
                {sites.length > 1 && (
                  <form className="flex items-center gap-2 border-b border-border/70 px-4 py-2.5" data-nodraft><input type="hidden" name="d" value={doc.name} />
                    <select key={sp.p} name="p" defaultValue={sp.p ?? ''} aria-label={tx('Project')} className="input min-w-0 !w-72"><option value="">{tx('All projects')} ({all.length})</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.n})</option>)}</select>
                    <button className="btn-ghost">{tx('Show')}</button></form>)}
                <form action={renewDocuments} data-reset><input type="hidden" name="name" value={doc.name} />
                  {!canRenew ? <p className="border-b border-border/70 px-4 py-2.5 text-[12px] text-muted">{tx('Those who keep the employee cards renew them here.')} <Link href="/app/why?p=hr.employees.change&m=hr" className="text-gold">{tx('Who can?')}</Link></p> : list.length > 0 && (
                    <div className="space-y-3 border-b border-border/70 px-4 py-3">
                      <p className="text-[12px] text-muted">{tx('Tick everybody who came to the training or brought a new document, and write its dates once. The old document stays on the card.')}</p>
                      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                        <Field label={tx('Renewed on')} required><DateField name="issued_on" defaultValue={today} required /></Field>
                        <Field label={months ? tx('Valid until (usually {n} months)', { n: months }) : tx('Valid until')} required><DateField name="expires_on" defaultValue={addMonths(today, months ?? 12)} required /></Field>
                        <button className="btn-gold col-span-2 sm:col-span-1">{tx('Renew the ticked ones')}</button>
                      </div>
                      <SelectAll name="who" />
                    </div>)}
                  <ul className="divide-y divide-border/70">{list.slice(0, SHOW).map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-4 hover:bg-gold/5">{canRenew && <input type="checkbox" name="who" value={p.id} aria-label={p.name} className="shrink-0" />}
                      <Link href={`/app/hr?id=${p.id}`} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 py-2 text-[13px]"><span className="min-w-0 flex-1"><b className="block truncate font-medium">{p.name}</b><span className="block truncate text-[12px] text-muted">{[p.reg_no, p.title, p.unit, p.site?.no].filter(Boolean).join(', ')}</span></span>
                        <Pill tone={p.until < today ? 'danger' : 'warn'}>{p.until < today ? tx('Expired {d}', { d: fmtDay(p.until) }) : tx('Until {d}', { d: fmtDay(p.until) })}</Pill></Link></li>))}</ul>
                </form>
              </Section>)}
            <Section title={tx('Hired and left, {y}', { y: today.slice(0, 4) })}>
              <ul className="flex h-52 gap-1 sm:gap-2">{D.months.map((m) => (
                <li key={m.month} className="flex min-w-0 flex-1 flex-col text-center text-[11px] tabular-nums" title={tx('{m}: {a} hired, {b} left', { m: month(m.month), a: m.hired, b: m.left })}>
                  <span className="flex min-h-0 flex-1 items-end justify-center gap-0.5" aria-hidden>
                    <span className="flex h-full w-[46%] flex-col justify-end">{m.hired}<i className="mt-0.5 rounded-t-sm bg-muted" style={{ height: `${(m.hired / peak) * 82}%` }} /></span>
                    <span className="flex h-full w-[46%] flex-col justify-end">{m.left}<i className="mt-0.5 rounded-t-sm bg-gold" style={{ height: `${(m.left / peak) * 82}%` }} /></span></span>
                  <span className="mt-1 text-muted">{month(m.month)}</span><span className="sr-only">{tx('{m}: {a} hired, {b} left', { m: month(m.month), a: m.hired, b: m.left })}</span>
                </li>))}</ul>
              <p className="mt-3 flex gap-5 text-[12px] text-muted"><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-muted" />{tx('Hired')}</span><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-gold" />{tx('Left the company')}</span></p>
            </Section>
          </div>
          <Section title={tx('Where employees are')}>
            {D.units.length ? <ul className="space-y-2.5 text-[13px]">{D.units.map((u) => (
              <li key={u.name ?? ''} className="grid grid-cols-[minmax(0,150px)_minmax(0,1fr)_52px] items-center gap-3"><span className="truncate">{u.name ?? tx('No unit')}</span>
                <span className="track h-2.5 overflow-hidden rounded-full"><span className="block h-full bg-gold" style={{ width: `${(u.n / top) * 100}%` }} /></span><b className="text-end font-semibold tabular-nums">{fmtNum(u.n, 0)}</b></li>))}</ul> : <Empty compact title={tx('No records yet')} />}
          </Section>
        </div>
      </div>
    </div>
  );
}

/** People whose newest document of this name has run out or runs out within 30 days, longest overdue first. */
async function renewals(supabase: Awaited<ReturnType<typeof requireActive>>['supabase'], name: string) {
  const due = (await documentsDue(supabase)).filter((d) => d.name === name).sort((a, b) => a.expires_on.localeCompare(b.expires_on)), people = new Map<string, any>();
  for (let i = 0; i < due.length; i += 150) {
    const { data: e, error } = await supabase.from('hr_employees').select('id, reg_no, first_name, last_name, title, org_units(name), projects(id, job_no, name)').in('id', due.slice(i, i + 150).map((x) => x.employee_id));
    if (error) throw new Error(error.message);
    for (const x of e ?? []) people.set(x.id, x);
  }
  return due.filter((x) => people.has(x.employee_id)).map((x) => { const e = people.get(x.employee_id), s = e.projects as { id: string; job_no: string; name: string } | null;
    return { id: x.employee_id, name: `${e.first_name} ${e.last_name}`, reg_no: e.reg_no as string, title: e.title as string | null, unit: e.org_units?.name as string | undefined, site: s && { id: s.id, no: s.job_no, name: `${s.job_no} ${s.name}` }, until: x.expires_on }; });
}
