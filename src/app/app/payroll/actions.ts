'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { between, moneyIn, num, str } from '@/lib/form';
import { fail } from '@/lib/fail';
import { calculateRun } from '@/lib/payroll-server';
import { isValidTckn } from '@/lib/edoc/ubl';
import { tx } from '@/lib/tx';

const why = (m: string) => (/row-level security|not allowed/.test(m) ? tx('You do not have permission for this.')
  : /duplicate key/.test(m) ? tx('This record already exists (same period or same start date).')
  : /check constraint/.test(m) ? tx('Check the fields (national ID 11 digits, IBAN TR + 24 digits, occupation code 1234.56).') : m);

export async function openRun(f: FormData) {
  const { supabase } = await requireActive();
  const period = str(f, 'period');
  if (!period || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) fail(tx('The period must be in YYYY-MM format.'));
  const { data, error } = await supabase.from('pr_runs').insert({ period }).select('id').single();
  if (error) fail(why(error.message));
  redirect(`/app/payroll/${data.id}`);
}

export async function calcRun(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const r = await calculateRun(supabase, id);
  if (!r.ok) fail(why(r.error));
  revalidatePath(`/app/payroll/${id}`);
}

export async function approveRun(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data, error } = await supabase.from('pr_runs').update({ status: 'approved' }).eq('id', id).eq('status', 'calculated').select('id');
  if (error) fail(why(error.message));
  if (!data?.length) fail(tx('The period is not in calculated status or you do not have permission.'));
  revalidatePath(`/app/payroll/${id}`);
}

export async function deleteRun(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('pr_runs').delete().eq('id', str(f, 'id')!).neq('status', 'approved').select('id');
  if (error || !data?.length) fail(why(error?.message ?? tx('An approved period cannot be deleted.')));
  redirect('/app/payroll');
}

/** The person's inputs for this period (overtime, extra payment, deduction, advance, days); then the period is recalculated. */
export async function saveLineInputs(f: FormData) {
  const { supabase } = await requireActive();
  const run = str(f, 'run_id')!, line = str(f, 'id')!;
  const { data: r } = await supabase.from('pr_runs').select('status').eq('id', run).maybeSingle();
  if (!r) fail(tx('Period not found.'));
  if (r.status === 'approved') fail(tx('An approved payroll cannot be changed.'));
  if (r.status === 'calculated') {
    const { error } = await supabase.from('pr_runs').update({ status: 'draft' }).eq('id', run);
    if (error) fail(why(error.message));
  }
  const days = between(f, 'days', tx('Premium days'), 0, 30);
  const { data: old } = await supabase.from('pr_lines').select('detail').eq('id', line).maybeSingle();
  const { error } = await supabase.from('pr_lines').update({
    overtime_hours: num(f, 'overtime_hours') ?? 0, additions: moneyIn(f, 'additions') ?? 0, deductions: moneyIn(f, 'deductions') ?? 0, advances: moneyIn(f, 'advances') ?? 0,
    ...(days != null ? { days } : {}), missing_days_reason: str(f, 'missing_days_reason'),
    detail: { ...(old?.detail ?? {}), days_manual: days != null },
  }).eq('id', line);
  if (error) fail(why(error.message));
  const c = await calculateRun(supabase, run);
  if (!c.ok) fail(why(c.error));
  revalidatePath(`/app/payroll/${run}`);
}

export async function savePayCard(f: FormData) {
  const { supabase } = await requireActive();
  const tckn = (str(f, 'tckn') ?? '').replace(/\D/g, '') || null;
  if (tckn && !isValidTckn(tckn)) fail(tx('The national ID check digit does not match.'));
  const iban = (str(f, 'iban') ?? '').replace(/\s/g, '').toUpperCase() || null;
  const wage = moneyIn(f, 'wage');
  if (!wage || !(wage > 0)) fail(tx('Salary is required.'));
  const row = {
    employee_id: str(f, 'employee_id'), valid_from: str(f, 'valid_from'), wage_kind: str(f, 'wage_kind') === 'net' ? 'net' : 'gross', wage,
    tckn, sgk_no: str(f, 'sgk_no'), occupation_code: str(f, 'occupation_code'), iban, sgk_doc_type: str(f, 'sgk_doc_type') ?? '01', note: str(f, 'note'),
  };
  if (!row.valid_from) fail(tx('Effective start date is required.'));
  const { error } = await supabase.from('hr_employee_pay').upsert(row, { onConflict: 'org_id,employee_id,valid_from' });
  if (error) fail(why(error.message));
  revalidatePath('/app/payroll/employees');
}

const rate = (f: FormData, k: string) => { const v = num(f, k); return v == null ? null : v / 100; };

/** Parameter: the organization's own dated row (the preset row is not changed, it is copied). */
export async function saveParams(f: FormData) {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const brackets: { upto: number | null; rate: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const r = num(f, `br_rate_${i}`);
    if (r == null) continue;
    brackets.push({ upto: moneyIn(f, `br_upto_${i}`), rate: r / 100 });
  }
  if (!brackets.length || brackets[brackets.length - 1].upto != null) fail(tx('Income tax brackets: the upper limit of the last bracket must be empty.'));
  for (let i = 1; i < brackets.length; i++) if ((brackets[i].upto ?? Infinity) <= (brackets[i - 1].upto ?? 0)) fail(tx('Bracket limits must be increasing.'));
  const row: Record<string, unknown> = {
    org_id: org, valid_from: str(f, 'valid_from'), min_wage_gross: moneyIn(f, 'min_wage_gross'), sgk_floor: moneyIn(f, 'sgk_floor'), sgk_ceiling: moneyIn(f, 'sgk_ceiling'),
    sgk_employee_rate: rate(f, 'sgk_employee_rate'), unemp_employee_rate: rate(f, 'unemp_employee_rate'), sgk_employer_rate: rate(f, 'sgk_employer_rate'),
    employer_incentive_rate: rate(f, 'employer_incentive_rate'), unemp_employer_rate: rate(f, 'unemp_employer_rate'), stamp_rate: (num(f, 'stamp_rate') ?? 0) / 1000,
    tax_brackets: brackets, mw_tax_exempt: f.get('mw_tax_exempt') === 'on', mw_stamp_exempt: f.get('mw_stamp_exempt') === 'on',
    severance_ceiling: moneyIn(f, 'severance_ceiling'), note: str(f, 'note'), responsible: str(f, 'responsible'),
    ...(f.get('verified') === 'on' ? { verified_at: new Date().toISOString(), verified_by: (await supabase.auth.getUser()).data.user?.id } : { verified_at: null, verified_by: null }),
  };
  if (Object.entries(row).some(([k, v]) => v == null && !['note', 'verified_at', 'verified_by'].includes(k))) fail(tx('All rates and amounts must be filled; enter the responsible person\'s name.'));
  const { error } = await supabase.from('pr_params').upsert(row, { onConflict: 'org_id,valid_from' });
  if (error) fail(why(error.message));
  revalidatePath('/app/payroll/parameters');
}

export async function saveEmployer(f: FormData) {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const { error } = await supabase.from('pr_settings').upsert({
    org_id: org, employer_name: str(f, 'employer_name'), sgk_workplace_no: (str(f, 'sgk_workplace_no') ?? '').replace(/\D/g, '') || null,
    tax_no: (str(f, 'tax_no') ?? '').replace(/\D/g, '') || null, monthly_hours: num(f, 'monthly_hours') ?? 225, overtime_factor: num(f, 'overtime_factor') ?? 1.5, declare_day: between(f, 'declare_day', tx('Declaration day'), 1, 28) ?? 26, pay_day: between(f, 'pay_day', tx('Pay day'), 1, 28) ?? 5, books_from: str(f, 'books_from'), labour_share: num(f, 'labour_share') ?? 75, updated_at: new Date().toISOString(),
  }, { onConflict: 'org_id' });
  if (error) fail(why(error.message));
  revalidatePath('/app/payroll/parameters');
}
