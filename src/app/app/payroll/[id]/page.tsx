import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Props, Select, SidePanel, Stat, StatGrid, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { needsOther } from '@/lib/approval';
import DateField from '@/components/DateField';
import { loadTills, tillFor } from '@/lib/cash-desk-server';
import { fmtDateTime, fmtDay, fmtNum, amountInput } from '@/lib/format';
import { todayIst } from '@/lib/day';
import { MISSING_DAY_REASONS, SGK_FORMAT_NOTE } from '@/lib/sgk';
import { approveRun, calcRun, deleteRun, saveLineInputs } from '../actions';
import { RUN_ST, tl } from '../nav';
import { paySalaries } from '../../cost/cash-weeks/actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { fetchAll } from '@/lib/fetch-all';
import { numberInput } from '@/lib/number';
import DeleteButton from '@/components/DeleteButton';

const whole = (v?: number | null) => fmtNum(v ?? 0);
/** Payroll breakdown: per-person items, period totals, calculate / approve, APHB file. */
export default async function Run(props: { params: Promise<{ id: string }>; searchParams: Promise<{ all?: string; kisi?: string; q?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const [canCalc, canApprove, canPay, tills, { data: run }, { data: lines }, { data: emps }] = await Promise.all([
    has('payroll.runs.calculate'), has('payroll.runs.approve'), has('maliyet.cash.change'), loadTills(supabase),
    supabase.from('pr_runs').select('*, pr_params(valid_from, responsible, verified_at)').eq('id', params.id).maybeSingle(),
    fetchAll(() => supabase.from('pr_lines').select('*').eq('run_id', params.id)),
    fetchAll(() => supabase.from('hr_employees').select('id, reg_no, first_name, last_name')),
  ]);
  if (!run) return <div className="p-6"><Empty title={tx('Period not found or you do not have permission to view it')} /></div>;
  const own = await needsOther(supabase, user.id, [run.status === 'calculated' ? run.calculated_by : null], 'payroll.runs.approve');
  const byId = new Map((emps ?? []).map((e) => [e.id as string, e]));
  const name = (id: string) => { const e = byId.get(id); return e ? `${e.first_name} ${e.last_name}` : '—'; };
  const rows = [...(lines ?? [])].sort((a, b) => name(a.employee_id).localeCompare(name(b.employee_id), 'tr'));
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = rows.filter((l) => !q || `${byId.get(l.employee_id)?.reg_no ?? ''} ${name(l.employee_id)}`.toLocaleLowerCase('tr-TR').includes(q));
  const t = (run.totals ?? {}) as Record<string, number>;
  const sel = rows.find((l) => l.id === searchParams.kisi);
  const editable = run.status !== 'approved' && canCalc;
  const p = run.pr_params as any;
  return (
    <div>
      <PageHead title={tx('Payroll · {period}', { period: run.period })} kicker={RUN_ST[run.status]}>
        {editable && <form action={calcRun}><input type="hidden" name="id" value={run.id} /><button className="btn-gold">{run.status === 'draft' ? tx('Calculate') : tx('Recalculate')}</button></form>}
        {run.status === 'calculated' && canApprove && !own && <form action={approveRun}><input type="hidden" name="id" value={run.id} /><button className="btn-ghost">{tx('Approve')}</button></form>}
        {run.status !== 'draft' && <a href={`/app/payroll/file?tur=aphb&run=${run.id}`} className="btn-ghost">{tx('APHB file')}</a>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
          <StatusPill s={run.status === 'calculated' ? 'pending' : run.status} label={RUN_ST[run.status]} />
          {p && <span>{tx('Parameters:')} {fmtDay(p.valid_from)} {tx('· responsible')} {p.responsible}{p.verified_at ? tx(' · verified') : tx(' · not verified')}</span>}
          {run.calculated_at && <span>{tx('Calculated: {calculated_at}', { calculated_at: fmtDateTime(run.calculated_at) })}</span>}
          {run.approved_at && <span>{tx('Approval: {approved_at}', { approved_at: fmtDateTime(run.approved_at) })}</span>}
          {run.status === 'calculated' && own && <span className="text-warn">{tx('The person who calculated cannot approve; another payroll officer must approve.')}</span>}
          {rows.length > 0 && <a href={`/app/payroll/file?tur=csv&run=${run.id}`} className="text-gold hover:underline">{tx('Breakdown (CSV)')}</a>}
          {run.status !== 'approved' && canCalc && <form action={deleteRun}><input type="hidden" name="id" value={run.id} /><DeleteButton what={tx('Payroll · {period}', { period: run.period })} className="text-danger hover:underline" whole>{tx('Delete period')}</DeleteButton></form>}
        </div>
        {rows.length > 0 && (
          <StatGrid cols={5}>
            <Stat label={tx('Total gross')} value={whole(t.total_gross)} sub={tx('{a} people', { a: t.people ?? 0 })} />
            <Stat label={tx('Net payable')} value={whole(t.payout)} />
            <Stat label={tx('Income + stamp tax')} value={whole((t.income_tax ?? 0) + (t.stamp_tax ?? 0))} />
            <Stat label={tx('SGK + unemployment (employee + employer)')} value={whole((t.sgk_employee ?? 0) + (t.unemp_employee ?? 0) + (t.sgk_employer ?? 0) + (t.unemp_employer ?? 0))} />
            <Stat label={tx('Employer cost')} value={whole(t.employer_cost)} tone="gold" />
          </StatGrid>
        )}
        {run.status === 'approved' && (
          <div className="card flex flex-wrap items-end gap-3 px-4 py-3 text-[13px]">
            {run.paid_on ? <><span className="flex-1">{tx('The salaries were paid on {d}.', { d: fmtDay(run.paid_on) })}{run.paid_from ? ` ${tills.find((x) => x.id === run.paid_from)?.name ?? ''}` : ''}</span>{(canApprove || canPay) && <form action={paySalaries}><input type="hidden" name="run" value={run.id} /><input type="hidden" name="how" value="undo" /><input type="hidden" name="back" value={`/app/payroll/${run.id}`} /><button className="text-[12px] text-muted hover:text-danger">{tx('Take the payment back')}</button></form>}</>
              : <><span className="min-w-0 flex-1"><b className="block font-medium">{tx('The salaries are not recorded as paid')}</b><span className="text-muted">{tx('Until then they stay in the weekly cash as a payment to come.')}</span></span>
                {(canApprove || canPay) && <form action={paySalaries} className="flex flex-wrap items-end gap-2"><input type="hidden" name="run" value={run.id} /><input type="hidden" name="back" value={`/app/payroll/${run.id}`} />
                  <DateField name="on" max={todayIst()} defaultValue={todayIst()} aria-label={tx('Paid on')} className="input !w-36" /><select name="account" defaultValue={tillFor(tills, 'TRY')?.id} aria-label={tx('From which account')} className="input !w-56">{tills.filter((x) => x.currency === 'TRY').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><button className="btn-gold">{tx('Paid')}</button></form>}</>}
          </div>)}
        {rows.length > 50 && (
          <form className="flex flex-wrap items-center gap-2"><input name="q" defaultValue={searchParams.q} placeholder={tx('Search emp. no., name')} className="input max-w-xs" /><button className="btn-ghost">{tx('Search')}</button></form>
        )}
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>{tx('Employee')}</th><th className="num">{tx('Day')}</th><th className="num">{tx('Gross')}</th><th className="num">{tx('Overtime')}</th><th className="num">{tx('Extra')}</th><th className="num">{tx('SGK employee')}</th><th className="num">{tx('Unemployment')}</th><th className="num">{tx('Income tax base')}</th><th className="num">{tx('Cumulative')}</th><th className="num">{tx('Income tax')}</th><th className="num">{tx('Stamp')}</th><th className="num">{tx('Net')}</th><th className="num">{tx('Deduction + advance')}</th><th className="num">{tx('Payable')}</th><th className="num">{tx('Employer cost')}</th></tr></thead>
            <tbody>{firstRows(list, searchParams).map((l) => (
              <tr key={l.id}>
                <td><Link href={`/app/payroll/${run.id}?kisi=${l.id}`} scroll={false} className="text-gold hover:underline">{name(l.employee_id)}</Link></td>
                <td className="num">{l.days}</td><td className="num">{tl(l.total_gross - l.overtime_pay - l.additions)}</td><td className="num">{tl(l.overtime_pay)}</td><td className="num">{tl(l.additions)}</td>
                <td className="num">{tl(l.sgk_employee)}</td><td className="num">{tl(l.unemp_employee)}</td><td className="num">{tl(l.tax_base)}</td><td className="num">{tl(l.cum_tax_base)}</td>
                <td className="num">{tl(l.income_tax)}</td><td className="num">{tl(l.stamp_tax)}</td><td className="num">{tl(l.net_pay)}</td>
                <td className="num">{tl(Number(l.deductions) + Number(l.advances))}</td><td className="num font-semibold">{tl(l.payout)}</td><td className="num">{tl(l.employer_cost)}</td>
              </tr>))}</tbody>
          </table><MoreRows of={list.length} />
          {!rows.length && <Empty compact title={tx('Not calculated yet')} text={tx('Press “Calculate” for staff with a salary card who work in this period.')} />}
        </div>
        <p className="text-[12px] text-muted">APHB: {tx(SGK_FORMAT_NOTE)}</p>
      </div>

      {sel && (
        <SidePanel title={name(sel.employee_id)} sub={tx('{period} payroll breakdown', { period: run.period })} close={`/app/payroll/${run.id}`}>
          <Props rows={[
            [tx('Premium days'), `${sel.days}${sel.missing_days_reason ? tx(' · missing-day reason {missing_days_reason}', { missing_days_reason: sel.missing_days_reason }) : ''}`],
            [tx('Card salary'), `${tl((sel.detail as any)?.wage)} (${(sel.detail as any)?.wage_kind === 'net' ? 'net' : tx('gross')})`],
            [tx('Total gross'), tl(sel.total_gross)], [tx('SGK base'), tl(sel.sgk_base)],
            [tx('SGK employee (14%) / unemployment (1%)'), `${tl(sel.sgk_employee)} / ${tl(sel.unemp_employee)}`],
            [tx('Income tax base / cumulative'), `${tl(sel.tax_base)} / ${tl(sel.cum_tax_base)}`],
            [tx('Income tax (calculated − minimum wage exemption)'), `${tl((sel.detail as any)?.income_tax_calc)} − ${tl(sel.income_tax_exempt)} = ${tl(sel.income_tax)}`],
            [tx('Stamp tax (calculated − exemption)'), `${tl((sel.detail as any)?.stamp_calc)} − ${tl(sel.stamp_exempt)} = ${tl(sel.stamp_tax)}`],
            [tx('Net salary'), tl(sel.net_pay)], [tx('Deduction / advance'), `${tl(sel.deductions)} / ${tl(sel.advances)}`], [tx('Payable'), tl(sel.payout)],
            [tx('Employer SGK / unemployment'), `${tl(sel.sgk_employer)} / ${tl(sel.unemp_employer)}`], [tx('Employer cost'), tl(sel.employer_cost)],
          ]} />
          {editable && (
            <form action={saveLineInputs} className="mt-4 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="id" value={sel.id} /><input type="hidden" name="run_id" value={run.id} />
              <Field label={tx('Overtime (hours)')}><input name="overtime_hours" defaultValue={amountInput(sel.overtime_hours, 6)} inputMode="decimal" className="input" /></Field>
              <Field label={tx('Extra payment (premium, bonus)')}><input name="additions" defaultValue={amountInput(sel.additions, 6)} inputMode="decimal" className="input" /></Field>
              <Field label={tx('Deduction (garnishment, union…)')}><input name="deductions" defaultValue={amountInput(sel.deductions, 6)} inputMode="decimal" className="input" /></Field>
              <Field label={tx('Advance')}><input name="advances" defaultValue={amountInput(sel.advances, 6)} inputMode="decimal" className="input" /></Field>
              <Field label={tx('Premium days (empty = automatic)')}><input name="days" defaultValue={numberInput((sel.detail as any)?.days_manual ? sel.days : '')} inputMode="numeric" className="input" /></Field>
              <Field label={tx('Missing-day reason')}><Select name="missing_days_reason" defaultValue={sel.missing_days_reason ?? ''} className="input"><option value="">—</option>{MISSING_DAY_REASONS.map(([c, l]) => <option key={c} value={c}>{c} · {l}</option>)}</Select></Field>
              <button className="btn-gold sm:col-span-2">{tx('Save and recalculate')}</button>
            </form>
          )}
        </SidePanel>
      )}
    </div>
  );
}
