import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DateField from '@/components/DateField';
import { Field, Pill, Props, Section, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addMonths, monthLabel } from '@/lib/finance';
import { fmtDate, pctText, amountInput } from '@/lib/format';
import { numberInput, parseMoney } from '@/lib/number';
import { grossToNet, netToGross, noticePay, pickParams, severancePay, toParams } from '@/lib/payroll';
import { saveEmployer, saveParams } from '../actions';
import { tl } from '../nav';
import { tx } from '@/lib/tx';

const pct = (v: unknown, d = 2) => Number((Number(v) * 100).toFixed(d));

type SP = { tarih?: string; duzenle?: string; tutar?: string; yon?: string; ay?: string; giris?: string; cikis?: string };

/** Dated payroll parameters, employer details and calculator (gross↔net, severance, notice). */
export default async function Params(props: { searchParams: Promise<SP> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const [canManage, { data: rows }, { data: employer }] = await Promise.all([
    has('payroll.params.manage'),
    supabase.from('pr_params').select('*').order('valid_from', { ascending: false }),
    supabase.from('pr_settings').select('*').maybeSingle(),
  ]);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const onDate = searchParams.tarih ?? today;
  const months = [...new Set([...(employer?.books_from ? [employer.books_from as string] : []), ...Array.from({ length: 6 }, (_, i) => addMonths(today.slice(0, 7), 1 - i))])].sort().reverse();
  const cur = pickParams((rows ?? []) as any[], onDate);
  const edit = searchParams.duzenle ? (rows ?? []).find((r) => r.id === searchParams.duzenle) : undefined;
  const brs = (edit?.tax_brackets ?? cur?.tax_brackets ?? []) as { upto: number | null; rate: number }[];

  // Calculator (GET form)
  const P = cur ? toParams(cur) : null;
  const amount = parseMoney(searchParams.tutar) ?? 0;
  const month = Number(searchParams.ay ?? today.slice(5, 7));
  const calc = P && amount > 0 ? (searchParams.yon === 'net' ? netToGross(amount, { month }, P) : grossToNet({ gross: amount, month }, P)) : null;
  const sev = P && amount > 0 && searchParams.giris && searchParams.cikis ? { k: severancePay({ start: searchParams.giris, end: searchParams.cikis, gross: calc?.gross ?? amount }, P), i: noticePay({ start: searchParams.giris, end: searchParams.cikis, gross: calc?.gross ?? amount }, P) } : null;

  return (
    <div>
      <PageHead title={tx('Payroll parameters')} kicker={tx('Dated · owner identified · editable on screen')} />
      <div className="space-y-4 p-4 sm:p-6">
        <p className="rounded-lg border border-warn px-3 py-2 text-[13px] text-warn">{tx('The preset rows are')} <b>{tx('examples')}</b>{tx('. The payroll officer must verify the values against Official Gazette, GİB and SGK announcements and save their own row for the organisation with “Copy and edit”.')}</p>
        <Section title={tx('Parameter rows')} pad={false}>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>{tx('Validity')}</th><th>{tx('Source')}</th><th className="num">{tx('Minimum wage')}</th><th className="num">{tx('SGK floor / ceiling')}</th><th className="num">{tx('SGK employee / unemployment')}</th><th className="num">{tx('Employer SGK − incentive / unemployment')}</th><th>{tx('Income tax brackets')}</th><th className="num">{tx('Severance ceiling')}</th><th>{tx('Responsible')}</th><th /></tr></thead>
              <tbody>{(rows ?? []).map((r) => (
                <tr key={r.id} className={cur?.id === r.id ? 'bg-surface-2' : ''}>
                  <td>{fmtDate(r.valid_from)}</td>
                  <td>{r.org_id ? <Pill tone="ok">{tx('Organisation\'s')}</Pill> : <Pill tone="warn">{tx('Example')}</Pill>}</td>
                  <td className="num">{tl(r.min_wage_gross)}</td>
                  <td className="num">{tl(r.sgk_floor)} / {tl(r.sgk_ceiling)}</td>
                  <td className="num">{pctText(pct(r.sgk_employee_rate))} / {pctText(pct(r.unemp_employee_rate))}</td>
                  <td className="num">{pctText(pct(r.sgk_employer_rate))} − {pct(r.employer_incentive_rate)} / {pctText(pct(r.unemp_employer_rate))}</td>
                  <td className="text-[12px]">{(r.tax_brackets as any[]).map((b) => `${b.upto ? tl(b.upto) : tx('and above')} ${pctText(pct(b.rate, 0))}`).join(' · ')}</td>
                  <td className="num">{tl(r.severance_ceiling)}</td>
                  <td className="text-[12px]">{r.responsible ?? '—'}{r.verified_at ? tx(' · verified') : ''}</td>
                  <td>{canManage && <Link href={`/app/payroll/parameters?duzenle=${r.id}`} className="text-gold hover:underline text-[12px]">{r.org_id ? tx('Edit') : tx('Copy and edit')}</Link>}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </Section>

        {canManage && (
          <Section title={edit ? tx('Parameter · {a}', { a: edit.org_id ? tx('edit') : tx('copy for organisation') }) : tx('New dated parameter')} sub={tx('Stamp tax per mille; rates in percent. Leave the upper limit of the last bracket empty.')}>
            <form action={saveParams} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4" key={edit?.id ?? 'yeni'}>
              <Field label={tx('Effective from')} required><DateField name="valid_from" required defaultValue={edit?.valid_from ?? ''} className="input" /></Field>
              <Field label={tx('Minimum wage (gross)')} required><input name="min_wage_gross" inputMode="decimal" defaultValue={amountInput(edit?.min_wage_gross, 6)} className="input" /></Field>
              <Field label={tx('SGK floor')}><input name="sgk_floor" inputMode="decimal" defaultValue={amountInput(edit?.sgk_floor, 6)} className="input" /></Field>
              <Field label={tx('SGK ceiling')}><input name="sgk_ceiling" inputMode="decimal" defaultValue={amountInput(edit?.sgk_ceiling, 6)} className="input" /></Field>
              <Field label={tx('SGK employee %')}><input name="sgk_employee_rate" inputMode="decimal" defaultValue={amountInput(edit ? pct(edit.sgk_employee_rate) : 14, 6)} className="input" /></Field>
              <Field label={tx('Unemployment employee %')}><input name="unemp_employee_rate" inputMode="decimal" defaultValue={amountInput(edit ? pct(edit.unemp_employee_rate) : 1, 6)} className="input" /></Field>
              <Field label={tx('SGK employer %')}><input name="sgk_employer_rate" inputMode="decimal" defaultValue={amountInput(edit ? pct(edit.sgk_employer_rate) : 20.75, 6)} className="input" /></Field>
              <Field label={tx('Treasury incentive (points)')}><input name="employer_incentive_rate" inputMode="decimal" defaultValue={amountInput(edit ? pct(edit.employer_incentive_rate) : 5, 6)} className="input" /></Field>
              <Field label={tx('Unemployment employer %')}><input name="unemp_employer_rate" inputMode="decimal" defaultValue={amountInput(edit ? pct(edit.unemp_employer_rate) : 2, 6)} className="input" /></Field>
              <Field label={tx('Stamp tax (per mille)')}><input name="stamp_rate" inputMode="decimal" defaultValue={amountInput(edit ? Number((Number(edit.stamp_rate) * 1000).toFixed(3)) : 7.59, 6)} className="input" /></Field>
              <Field label={tx('Severance pay ceiling')}><input name="severance_ceiling" inputMode="decimal" defaultValue={amountInput(edit?.severance_ceiling, 6)} className="input" /></Field>
              <Field label={tx('Minimum wage exemption')}><span className="flex gap-4 py-2 text-[13px]"><label><input type="checkbox" name="mw_tax_exempt" defaultChecked={edit?.mw_tax_exempt ?? true} /> GV</label><label><input type="checkbox" name="mw_stamp_exempt" defaultChecked={edit?.mw_stamp_exempt ?? true} /> {tx('Stamp')}</label></span></Field>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Field key={i} label={tx('Bracket {a}: upper limit / %', { a: i + 1 })}>
                  <span className="flex gap-2"><input name={`br_upto_${i}`} inputMode="decimal" defaultValue={amountInput(brs[i]?.upto, 6)} placeholder={i === brs.length - 1 ? tx('empty') : ''} className="input" /><input name={`br_rate_${i}`} inputMode="decimal" defaultValue={amountInput(brs[i] ? pct(brs[i].rate, 0) : '', 6)} className="input !w-20" /></span>
                </Field>))}
              <Field label={tx('Responsible person')} required><input name="responsible" required defaultValue={edit?.org_id ? edit.responsible ?? '' : ''} className="input" /></Field>
              <Field label={tx('Verification')}><label className="flex items-center gap-2 py-2 text-[13px]"><input type="checkbox" name="verified" defaultChecked={!!edit?.verified_at && !!edit.org_id} /> {tx('I verified it from the official source')}</label></Field>
              <Field label={tx('Note / source')} wide><input name="note" defaultValue={edit?.note ?? ''} className="input" /></Field>
              <button className="btn-gold sm:col-span-3 lg:col-span-4">{tx('Save')}</button>
            </form>
          </Section>
        )}

        <Section title={tx('Employer details')} sub={tx('For SGK files and overtime')}>
          <form action={saveEmployer} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Field label={tx('Employer legal name')}><input name="employer_name" defaultValue={employer?.employer_name ?? ''} className="input" disabled={!canManage} /></Field>
            <Field label={tx('SGK workplace registration no.')} hint={tx('20–30 digits')}><input data-code name="sgk_workplace_no" defaultValue={employer?.sgk_workplace_no ?? ''} inputMode="numeric" className="input" disabled={!canManage} /></Field>
            <Field label={tx('Tax no.')}><input data-code name="tax_no" defaultValue={employer?.tax_no ?? ''} inputMode="numeric" className="input" disabled={!canManage} /></Field>
            <Field label={tx('Monthly working hours')}><input name="monthly_hours" defaultValue={amountInput(employer?.monthly_hours ?? 225, 6)} inputMode="decimal" className="input" disabled={!canManage} /></Field>
            <Field label={tx('Overtime multiplier')}><input name="overtime_factor" defaultValue={amountInput(employer?.overtime_factor ?? 1.5, 6)} inputMode="decimal" className="input" disabled={!canManage} /></Field>
            <Field label={tx('Declaration day')} hint={tx('Of the next month')}><input name="declare_day" defaultValue={numberInput(employer?.declare_day ?? 26)} inputMode="numeric" className="input" disabled={!canManage} /></Field>
            <Field label={tx('Minimum labour, share asked %')} hint={tx('The office asks for the ratio less a quarter')}><input name="labour_share" defaultValue={amountInput(employer?.labour_share ?? 75, 6)} inputMode="decimal" className="input" disabled={!canManage} /></Field>
            <Field label={tx('Pay day')} hint={tx('Of the next month')}><input name="pay_day" defaultValue={numberInput(employer?.pay_day ?? 5)} inputMode="numeric" className="input" disabled={!canManage} /></Field>
            <Field label={tx('In the books since')} hint={tx('An approved payroll of this month or later is booked by itself')}><Select name="books_from" defaultValue={employer?.books_from ?? ''} className="input" disabled={!canManage}><option value="">{tx('Not booked')}</option>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</Select></Field>
            {canManage && <button className="btn-ghost sm:col-span-3 lg:col-span-5">{tx('Save')}</button>}
          </form>
        </Section>

        <Section title={tx('Calculator')} sub={cur ? tx('With parameter of {valid_from} ({b})', { valid_from: fmtDate(cur.valid_from), b: cur.org_id ? tx('organisation\'s') : tx('example') }) : tx('No parameter for this date')}>
          <form className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6 lg:items-end">
            <Field label={tx('Amount')}><input name="tutar" defaultValue={searchParams.tutar ?? ''} inputMode="decimal" className="input" /></Field>
            <Field label={tx('Direction')}><select name="yon" defaultValue={searchParams.yon ?? 'brut'} className="input"><option value="brut">{tx('Gross to net')}</option><option value="net">{tx('Net to gross')}</option></select></Field>
            <Field label={tx('Month')}><input data-code name="ay" defaultValue={month} inputMode="numeric" className="input" /></Field>
            <Field label={tx('Date (parameter)')}><DateField name="tarih" defaultValue={onDate} className="input" /></Field>
            <Field label={tx('Hire date (severance/notice)')}><DateField name="giris" defaultValue={searchParams.giris ?? ''} className="input" /></Field>
            <Field label={tx('Outflow')}><DateField name="cikis" defaultValue={searchParams.cikis ?? ''} className="input" /></Field>
            <button className="btn-ghost">{tx('Calculate')}</button>
          </form>
          {calc && (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <Props title={tx('Monthly salary')} rows={[
                [tx('Gross'), tl(calc.total_gross)], [tx('SGK employee / unemployment'), `${tl(calc.sgk_employee)} / ${tl(calc.unemp_employee)}`],
                [tx('Income tax (after exemption)'), tx('{income_tax} (exemption {income_tax_exempt})', { income_tax: tl(calc.income_tax), income_tax_exempt: tl(calc.income_tax_exempt) })], [tx('Stamp tax'), tx('{stamp_tax} (exemption {stamp_exempt})', { stamp_tax: tl(calc.stamp_tax), stamp_exempt: tl(calc.stamp_exempt) })],
                [tx('Net'), tl(calc.net_pay)], [tx('Employer SGK / unemployment'), `${tl(calc.sgk_employer)} / ${tl(calc.unemp_employer)}`], [tx('Employer cost'), tl(calc.employer_cost)],
              ]} />
              {sev && <Props title={tx('Severance and notice')} rows={[
                [tx('Length of service'), tx('{days} days', { days: sev.k.days })], [tx('Severance pay'), sev.k.eligible ? tx('{gross} gross · stamp {stamp_tax} · net {net}{d}', { gross: tl(sev.k.gross), stamp_tax: tl(sev.k.stamp_tax), net: tl(sev.k.net), d: sev.k.capped ? ' (tavandan)' : '' }) : tx('less than 1 year: not eligible')],
                [tx('Notice period'), tx('{weeks} weeks', { weeks: sev.i.weeks })], [tx('Payment in lieu of notice'), tx('{gross} gross · income tax {income_tax} · stamp {stamp_tax} · net {net}', { gross: tl(sev.i.gross), income_tax: tl(sev.i.income_tax), stamp_tax: tl(sev.i.stamp_tax), net: tl(sev.i.net) })],
              ]} />}
            </div>
          )}
          <p className="mt-3 text-[12px] text-muted">{tx('Regular fringe benefits (meals, travel, bonus) should be added to the salary for severance; notice tax is calculated assuming a zero year-to-date cumulative base.')}</p>
        </Section>
      </div>
    </div>
  );
}
