import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, MoreFields, Pill, Section, Select, SidePanel, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtNum } from '@/lib/format';
import { LEAVE_KIND as KIND, LEAVE_STATUS as ST, LEGAL_NOTE, type Balance } from '@/lib/leave';
import { addCertificate, askLeave, cancelLeave, completeExit, decideLeave, removeCertificate, saveEmployee, savePrivate } from './actions';
import LeaveForm from './LeaveForm';
import { tx } from '@/lib/tx';
import { fetchAll } from '@/lib/fetch-all';
import { documentsDue } from '@/lib/hr-documents';
import { loadRights } from '@/lib/rights';
import { numberInput } from '@/lib/number';
import DeleteButton from '@/components/DeleteButton';
import ConfirmButton from '@/components/ConfirmButton';

const SHOW = 200;
const d1 = (n: unknown) => fmtNum(Number(n ?? 0), 1);
type Holding = { source: string; id: string; code: string; name: string; since: string };
type Account = { user_id: string; name: string };
type Private = { birth_date?: string | null; address?: string | null; emergency_contact?: string | null };

export default async function HR(props: { searchParams: Promise<{ id?: string; q?: string; durum?: string; kisisel?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const until = `${Number(today.slice(0, 4)) + 1}-12-31`;
  const [rights, due, { data: emps }, { data: leaves }, { data: units }, { data: hols }, { data: set }, { data: sites }] = await Promise.all([
    loadRights(supabase, 'hr'), documentsDue(supabase),
    fetchAll(() => supabase.from('hr_employees').select('*').order('last_name')),
    supabase.from('hr_leaves').select('*').order('start_date', { ascending: false }).limit(300),
    supabase.from('org_units').select('id, name').eq('org_id', org).order('name'),
    supabase.from('hr_holidays').select('day, name, half_day').gte('day', `${today.slice(0, 4)}-01-01`).lte('day', until).order('day'),
    supabase.from('hr_settings').select('saturday_workday').maybeSingle(),
    supabase.from('projects').select('id, job_no, name, is_active').order('job_no').limit(500),
  ]);
  const canAdd = rights.has('hr.employees.create'), canChange = rights.has('hr.employees.change'), canDecide = rights.has('hr.leaves.decide'), canOffboard = rights.has('hr.employees.offboard'), canHolidays = rights.has('hr.holidays.change');
  const bosses = (emps ?? []).filter((e) => !e.end_date || e.end_date >= today);
  const byId = new Map((emps ?? []).map((e) => [e.id as string, e]));
  const { data: selCerts } = searchParams.id && searchParams.id !== 'yeni'
    ? await supabase.from('hr_certificates').select('*').eq('employee_id', searchParams.id).order('expires_on', { nullsFirst: false })
    : { data: [] };
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (emps ?? []).filter((e) => !q || `${e.reg_no} ${e.first_name} ${e.last_name} ${e.title ?? ''}`.toLocaleLowerCase('tr-TR').includes(q));
  // The balance is computed per person in the database, so only the people on screen are asked for.
  const balanceIds = Array.from(new Set([...list.slice(0, SHOW).map((e) => e.id), ...(emps ?? []).filter((e) => e.user_id === user.id || e.id === searchParams.id).map((e) => e.id)]));
  const { data: bal } = balanceIds.length ? await supabase.from('hr_leave_balance').select('*').in('employee_id', balanceIds) : { data: [] };
  const balances = new Map(((bal ?? []) as Balance[]).map((b) => [b.employee_id, b]));
  const balance = (id: string) => balances.get(id);
  const who = (id: string) => { const e = byId.get(id); return e ? `${e.first_name} ${e.last_name}` : '—'; };
  const durum = searchParams.durum ?? 'pending';
  const shown = (leaves ?? []).filter((l) => durum === 'hepsi' || l.status === durum);
  const me = (emps ?? []).find((e) => e.user_id === user.id);
  const active = (e: any) => !e.exit_completed_at && (!e.end_date || e.end_date >= today);
  const askFor = (canChange ? (emps ?? []).filter(active) : me && active(me) ? [me] : [])
    .map((e) => { const x = balance(e.id); return { id: e.id as string, name: `${e.first_name} ${e.last_name}`, remaining: x ? Number(x.remaining) : null }; });
  const sel = searchParams.id === 'yeni' ? {} as any : (emps ?? []).find((e) => e.id === searchParams.id);
  const selIsMe = !!sel?.id && sel.user_id === user.id;

  // When a card is opened: custody items and account options. The personal section opens only on request; the read is logged.
  let holdings: Holding[] = [], accounts: Account[] = [], priv: Private | null = null, looks: { actor: string; at: string }[] = [];
  if (sel?.id) {
    const [h, a, p, l] = await Promise.all([
      supabase.rpc('hr_employee_holdings', { p_employee: sel.id }),
      canChange ? supabase.rpc('hr_account_choices') : Promise.resolve({ data: [] }),
      searchParams.kisisel === '1' || selIsMe ? supabase.rpc('hr_open_private', { p_employee: sel.id }) : Promise.resolve({ data: null, error: null }),
      selIsMe ? supabase.from('core_pii_access_log').select('actor, at').eq('subject_id', sel.id).order('at', { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
    ]);
    holdings = (h.data ?? []) as Holding[];
    accounts = (a.data ?? []) as Account[];
    priv = p.data && !('error' in p && p.error) ? (((p.data as Private[])[0]) ?? {}) : null;
    looks = (l.data ?? []) as { actor: string; at: string }[];
  }
  const lookers = looks.length ? (await supabase.from('profiles').select('id, first_name, last_name, email').in('id', Array.from(new Set(looks.map((l) => l.actor))))).data ?? [] : [];
  const lookerName = (id: string) => { const p = lookers.find((x) => x.id === id); return p ? [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email : '—'; };
  const b = sel?.id ? balance(sel.id) : undefined;
  const linked = sel?.user_id ? accounts.find((a) => a.user_id === sel.user_id) : undefined;

  return (
    <div>
      <PageHead title={tx('Employees and leave')} kicker={tx('Human Resources')}>
        {canAdd && <Link href="/app/hr?id=yeni" scroll={false} className="btn-gold">{tx('Add employee')}</Link>}
        <Link href="/app/hr/holidays" className="btn-ghost">{canHolidays ? tx('Holiday calendar') : tx('Public holidays')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <Section title={tx('Employee')} sub={tx('Without permission you only see your own card')} pad={false}>
          <form className="flex gap-2 p-3"><input name="q" defaultValue={searchParams.q} placeholder={tx('Search employee no., name, job title')} className="input max-w-xs" /><button className="btn-ghost">{tx('Search')}</button></form>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>{tx('Emp. no.')}</th><th>{tx('Full name')}</th><th>{tx('Job title')}</th><th>{tx('Unit')}</th><th>{tx('Hire date')}</th><th className="num">{tx('Annual leave left')}</th></tr></thead>
              <tbody>{list.slice(0, SHOW).map((e) => { const x = balance(e.id); return (
                <tr key={e.id}>
                  <td className="code">{e.reg_no}</td>
                  <td><Link href={`/app/hr?id=${e.id}`} scroll={false} className="text-gold hover:underline">{e.first_name} {e.last_name}</Link>{e.exit_completed_at && <span className="ms-2"><Pill tone="muted" dot={false}>{tx('Left')}</Pill></span>}</td>
                  <td>{e.title ?? '—'}</td>
                  <td>{(units ?? []).find((u) => u.id === e.unit_id)?.name ?? '—'}</td>
                  <td>{fmtDate(e.start_date)}</td>
                  <td className={`num ${x && Number(x.remaining) < 0 ? 'text-danger' : ''}`}>{x ? tx('{remaining} days', { remaining: d1(x.remaining) }) : '—'}</td>
                </tr>); })}</tbody>
            </table>
          </div>
          {list.length > SHOW && <p className="border-t border-border px-4 py-2.5 text-[12px] text-muted">{tx('Showing the first {n} of {total}. Search to narrow the list.', { n: SHOW, total: fmtNum(list.length, 0) })}</p>}
          {!list.length && <Empty compact title={tx('No employee card you can view')} text={tx('To view cards, your organisation admin must grant you the “Human resources” profile.')} />}
        </Section>

        {due.length > 0 && (rights.has('hr.employees.view') ? (
          <Link href="/app/hr/centre" className="card flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-[13px] hover:border-gold"><span className="min-w-0 flex-1">{tx('{a} documents of employees have run out, {b} more run out within 30 days.', { a: fmtNum(due.filter((d) => d.expires_on < today).length, 0), b: fmtNum(due.filter((d) => d.expires_on >= today).length, 0) })}</span><span className="text-gold">{tx('Renew them in the people centre')} →</span></Link>
        ) : (
          <Section title={tx('Your documents that run out')} pad={false}>
            <ul className="divide-y divide-border">{due.map((c) => (
              <li key={c.name} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]"><span className="flex-1">{c.name}</span>
                <span className={`num ${c.expires_on < today ? 'text-danger' : 'text-muted'}`}>{c.expires_on < today ? tx('Expired · ') : ''}{fmtDate(c.expires_on)}</span>
              </li>))}</ul>
          </Section>))}

        <Section title={tx('Leave request')} sub={tx(LEGAL_NOTE)}>
          {askFor.length
            ? <LeaveForm action={askLeave} people={askFor} mine={me?.id} holidays={(hols ?? []) as { day: string; name: string; half_day: boolean }[]} saturdayWorkday={set?.saturday_workday ?? true} />
            : <Empty compact title={tx('You have no employee card to request leave with')} text={me ? tx('Your employee card shows a past termination date; leave cannot be requested.') : tx('Your account is not linked to an employee card. Ask Human Resources to link your card to your account; then you can request leave here and see your remaining days.')} />}
        </Section>

        <StatusTabs cur={durum} href={(k) => `/app/hr?durum=${k}`} tabs={[{ k: 'pending', l: tx('Waiting'), n: (leaves ?? []).filter((l) => l.status === 'pending').length, tone: 'warn' }, { k: 'approved', l: tx('Approved'), tone: 'ok' }, { k: 'rejected', l: tx('Declined'), tone: 'danger' }, { k: 'cancelled', l: tx('Cancelled') }, { k: 'hepsi', l: tx('Everything') }]} />
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>{tx('Employee')}</th><th>{tx('Type')}</th><th>{tx('Date')}</th><th className="num">{tx('Working days')}</th><th>{tx('Note')}</th><th>{tx('Status')}</th><th /></tr></thead>
            <tbody>{shown.map((l) => (
              <tr key={l.id}>
                <td>{who(l.employee_id)}</td><td>{KIND[l.kind]}</td><td>{fmtDate(l.start_date)} – {fmtDate(l.end_date)}</td><td className="num">{d1(l.days)}</td>
                <td className="max-w-[220px] truncate text-muted" title={l.note ?? ''}>{l.note ?? ''}</td>
                <td><StatusPill s={l.status} label={ST[l.status]} />{l.decision_note && <p className="mt-1 max-w-[220px] text-[12px] text-muted">{l.decision_note}</p>}</td>
                <td>
                  {canDecide && l.status === 'pending' && l.employee_id !== me?.id && (
                    <form action={decideLeave} className="flex justify-end gap-2"><input type="hidden" name="id" value={l.id} />
                      <button name="status" value="approved" className="btn-ghost !py-1 text-[12px]">{tx('Approve')}</button>
                      <button name="status" value="rejected" className="btn-danger !py-1 text-[12px]">{tx('Reject')}</button></form>)}
                  {l.status === 'pending' && l.employee_id === me?.id && (
                    <form action={cancelLeave} className="flex justify-end"><input type="hidden" name="id" value={l.id} />
                      <ConfirmButton title={tx('Cancel your leave request?')} message={tx('It stays in the list as cancelled.')} confirmLabel={tx('Yes, cancel it')} className="btn-ghost !py-1 text-[12px]">{tx('Cancel record')}</ConfirmButton></form>)}
                </td>
              </tr>))}</tbody>
          </table>
          {!shown.length && <Empty compact title={tx('No leave records')} />}
        </div>
      </div>

      {sel && (
        <SidePanel title={sel.id ? `${sel.first_name} ${sel.last_name}` : tx('New employee')} close="/app/hr">
          {b && (
            <div className="mb-4 grid grid-cols-3 gap-2 text-center text-[12px]">
              <div className="rounded-lg bg-surface-2 p-2"><p className="text-muted">{tx('Entitled (total)')}</p><p className="num text-[16px] font-semibold">{d1(b.earned)}</p></div>
              <div className="rounded-lg bg-surface-2 p-2"><p className="text-muted">{tx('Used')}</p><p className="num text-[16px] font-semibold">{d1(b.used)}</p></div>
              <div className="rounded-lg bg-surface-2 p-2"><p className="text-muted">{tx('Remaining')}</p><p className={`num text-[16px] font-semibold ${Number(b.remaining) < 0 ? 'text-danger' : ''}`}>{d1(b.remaining)}</p></div>
              <p className="col-span-3 text-start text-muted">{tx('Seniority {service_years} years · pending requests {pending} days · {next_accrual_days} days will be added on {next_accrual_on}. Unused days carry over.', { service_years: b.service_years, pending: d1(b.pending), next_accrual_on: fmtDate(b.next_accrual_on), next_accrual_days: b.next_accrual_days })}</p>
            </div>)}
          <form action={saveEmployee} className="grid gap-3 sm:grid-cols-2" key={sel.id ?? 'yeni'}>
            {sel.id && <input type="hidden" name="id" value={sel.id} />}
            <Field label={tx('Employee no.')} required><input name="reg_no" defaultValue={sel.reg_no} required className="input" /></Field>
            <Field label={tx('Job title')}><input name="title" defaultValue={sel.title ?? ''} className="input" /></Field>
            <Field label={tx('Name')} required><input name="first_name" defaultValue={sel.first_name} required className="input" /></Field>
            <Field label={tx('Last name')} required><input name="last_name" defaultValue={sel.last_name} required className="input" /></Field>
            <Field label={tx('Hire date')} required><DateField name="start_date" defaultValue={sel.start_date ?? ''} required /></Field>
            <Field label={tx('Unit')}><Select name="unit_id" defaultValue={sel.unit_id ?? ''} className="input"><option value="">{tx('— No unit —')}</option>{(units ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
            <Field label={tx('Construction site')} hint={tx('Social security declarations are counted for this site')}><Select name="project_id" defaultValue={sel.project_id ?? ''} className="input"><option value="">{tx('— Not on a site —')}</option>{(sites ?? []).filter((p) => p.is_active || p.id === sel.project_id).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></Field>
            <Field label={tx('Reports to')} wide hint={tx('Cards this person sends for approval go to this manager first, then to the manager above.')}><Select name="manager_id" defaultValue={sel.manager_id ?? ''} className="input"><option value="">{tx('— Nobody —')}</option>{bosses.filter((e) => e.id !== sel.id).map((e) => <option key={e.id} value={e.id}>{e.first_name} {e.last_name}{e.title ? ` · ${e.title}` : ''}</option>)}</Select></Field>
            <MoreFields what={tx('e-mail, phone, leave days, termination, user account, note')} open={!!sel.end_date}>
            <Field label={tx('Work email')}><input name="email" type="email" defaultValue={sel.email ?? ''} className="input" /></Field>
            <Field label={tx('Work phone')}><input name="phone" defaultValue={sel.phone ?? ''} className="input" /></Field>
            <Field label={tx('Annual leave by contract (days)')} hint={tx('The statutory entitlement is calculated by the system; enter this if the contract grants more.')}><input name="annual_leave_days" inputMode="decimal" defaultValue={numberInput(sel.annual_leave_days ?? 14)} className="input" /></Field>
            <Field label={tx('Leave used before our records')} hint={tx('Days this person had already used when the leave list here began.')}><input name="leave_before" inputMode="decimal" defaultValue={numberInput(sel.leave_before ?? 0)} className="input" /></Field>
            <Field label={tx('Termination date')}><DateField name="end_date" defaultValue={sel.end_date ?? ''} /></Field>
            {canChange && (
              <Field label={tx('User account')} wide hint={tx('So the person can request leave and see their own card.')}>
                <Select name="user_id" defaultValue={sel.user_id ?? ''} className="input"><option value="">{tx('— Not linked —')}</option>
                  {sel.user_id && !linked && <option value={sel.user_id}>{tx('(linked account)')}</option>}
                  {accounts.map((a) => <option key={a.user_id} value={a.user_id}>{a.name}</option>)}</Select>
              </Field>)}
            <Field label={tx('Note')} wide><textarea name="note" defaultValue={sel.note ?? ''} rows={3} className="input" /></Field>
            </MoreFields>
            {(sel.id ? canChange : canAdd) && <button className="btn-gold sm:col-span-2">{tx('Save')}</button>}
          </form>

          {sel.id && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-[14px] font-semibold">{tx('Personal details')}</p>
              {priv ? (
                <form action={savePrivate} className="mt-2 grid gap-3 sm:grid-cols-2" key={`p-${sel.id}`}>
                  <input type="hidden" name="employee_id" value={sel.id} />
                  <Field label={tx('Date of birth')} hint={tx('For the under-18 and over-50 leave entitlement rule.')}><DateField name="birth_date" defaultValue={priv.birth_date ?? ''} disabled={!canChange} /></Field>
                  <Field label={tx('Emergency contact')}><input name="emergency_contact" defaultValue={priv.emergency_contact ?? ''} className="input" disabled={!canChange} /></Field>
                  <Field label={tx('Address')} wide><textarea name="address" defaultValue={priv.address ?? ''} rows={2} className="input" disabled={!canChange} /></Field>
                  {canChange && <button className="btn-ghost sm:col-span-2">{tx('Save personal details')}</button>}
                </form>
              ) : (
                <div className="mt-1 text-[13px] text-muted">
                  <p>{tx('Date of birth, address and next-of-kin details are hidden. When you open them, your name and the time are written to the access log; the person also sees this record.')}</p>
                  <Link href={`/app/hr?id=${sel.id}&kisisel=1`} scroll={false} className="btn-ghost mt-2 inline-block">{tx('Show personal details')}</Link>
                </div>)}
              {selIsMe && (
                <div className="mt-3 text-[12px]">
                  <p className="font-medium">{tx('Who viewed your personal details')}</p>
                  {looks.length ? <ul className="mt-1 text-muted">{looks.map((l, i) => <li key={i}>{lookerName(l.actor)} · {fmtDateTime(l.at)}</li>)}</ul> : <p className="text-muted">{tx('Nobody has opened them yet.')}</p>}
                </div>)}
            </div>)}

          {sel.id && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-[14px] font-semibold">{tx('Items in custody')}</p>
              {holdings.length ? (
                <ul className="mt-1 divide-y divide-border text-[13px]">{holdings.map((h) => (
                  <li key={h.source + h.id} className="flex items-center gap-3 py-2">
                    <Pill tone="muted" dot={false}>{h.source === 'it' ? 'BT' : tx('Tool')}</Pill>
                    <span className="code">{h.code}</span><span className="flex-1">{h.name}</span><span className="text-muted">{fmtDate(h.since)}</span>
                  </li>))}</ul>
              ) : <p className="mt-1 text-[13px] text-muted">{tx('No IT asset or tool in custody.')}</p>}
            </div>)}

          {sel.id && (sel.end_date || sel.exit_completed_at) && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-[14px] font-semibold">{tx('Offboarding')}</p>
              {sel.exit_completed_at ? (
                <p className="mt-1 text-[13px] text-ok">{tx('Exit completed on {exit_completed_at}.', { exit_completed_at: fmtDateTime(sel.exit_completed_at) })}</p>
              ) : (
                <>
                  <ul className="mt-2 space-y-1 text-[13px]">
                    <li className={sel.end_date <= today ? 'text-ok' : 'text-warn'}>{tx('{a} Termination date: {end_date}{c}', { a: sel.end_date <= today ? '✓' : '○', end_date: fmtDate(sel.end_date), c: sel.end_date > today ? tx(' (not yet reached)') : '' })}</li>
                    <li className={holdings.length ? 'text-warn' : 'text-ok'}>{holdings.length ? tx('○ {length} custody items must be returned (from the IT assets and tool custody screens)', { length: holdings.length }) : tx('✓ Custody items returned')}</li>
                    <li className="text-muted">{sel.user_id ? tx('○ The user account will be suspended in this organisation with “Complete exit”') : tx('— No linked user account')}</li>
                  </ul>
                  {canOffboard && (
                    <form action={completeExit} className="mt-3"><input type="hidden" name="employee_id" value={sel.id} />
                      <button className="btn-danger" disabled={sel.end_date > today || holdings.length > 0}>{tx('Complete exit')}</button></form>)}
                </>)}
            </div>)}

          {sel.id && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-[14px] font-semibold">{tx('Documents and certificates')}</p>
              <ul className="mt-1 divide-y divide-border text-[13px]">{(selCerts ?? []).map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2">
                  <span className="flex-1">{c.name}</span>
                  <span className={`num ${c.expires_on && c.expires_on < today ? 'text-danger' : 'text-muted'}`}>{c.expires_on ? tx('until {expires_on}', { expires_on: fmtDate(c.expires_on) }) : tx('No expiry')}</span>
                  {canChange && <form action={removeCertificate}><input type="hidden" name="id" value={c.id} /><DeleteButton what={c.name} label={tx('Delete document')} className="text-danger">×</DeleteButton></form>}
                </li>))}</ul>
              {canChange && (
                <form action={addCertificate} className="mt-2 grid gap-3 sm:grid-cols-2" key={`c-${sel.id}`}>
                  <input type="hidden" name="employee_id" value={sel.id} />
                  <Field label={tx('Document name')} wide required><input name="name" required placeholder={tx('e.g. Working at height training')} className="input" /></Field>
                  <Field label={tx('Issue date')}><DateField name="issued_on" /></Field>
                  <Field label={tx('Valid until')}><DateField name="expires_on" /></Field>
                  <button className="btn-ghost sm:col-span-2">{tx('+ Add document')}</button>
                </form>)}
            </div>)}
        </SidePanel>)}
    </div>
  );
}
