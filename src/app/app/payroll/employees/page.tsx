import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Props, SidePanel } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { noticePay, severancePay, toParams } from '@/lib/payroll';
import { loadParamsFor } from '@/lib/payroll-server';
import { EXIT_REASONS } from '@/lib/sgk';
import { savePayCard } from '../actions';
import { PayNav, tl } from '../nav';
import { tx } from '@/lib/tx';
import { fetchAll } from '@/lib/fetch-all';
import { numberInput } from '@/lib/number';

/** Employee salary card: salary, national ID, SGK no., occupation code, IBAN. Opens only with the "Salary card: view" permission. */
export default async function PayCards({ searchParams }: { searchParams: { id?: string; q?: string } }) {
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const [canView, canManage] = await Promise.all([has('payroll.pay.view'), has('payroll.pay.manage')]);
  if (!canView) {
    return (
      <div>
        <PageHead title={tx('Employee salary card')} kicker={tx('Payroll')} />
        <PayNav at="/app/payroll/employees" />
        <div className="p-6"><Empty title={tx('You do not have permission to view salary data')} text={tx('The “Salary card: view” permission exists only in the “Payroll” profile; the standard profile does not have it.')} /></div>
      </div>
    );
  }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const [{ data: emps }, { data: cards }, prow] = await Promise.all([
    fetchAll(() => supabase.from('hr_employees').select('id, reg_no, first_name, last_name, title, start_date, end_date').order('last_name')),
    fetchAll(() => supabase.from('hr_employee_pay').select('*').order('valid_from', { ascending: false })),
    loadParamsFor(supabase, today),
  ]);
  const byEmp = new Map<string, any[]>();
  for (const c of cards ?? []) { const a = byEmp.get(c.employee_id); if (a) a.push(c); else byEmp.set(c.employee_id, [c]); }
  const current = (id: string) => byEmp.get(id)?.find((c) => c.valid_from <= today) ?? byEmp.get(id)?.[0];
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (emps ?? []).filter((e) => !q || `${e.reg_no} ${e.first_name} ${e.last_name}`.toLocaleLowerCase('tr-TR').includes(q));
  const sel = (emps ?? []).find((e) => e.id === searchParams.id);
  const card = sel ? current(sel.id) : undefined;
  const P = prow ? toParams(prow) : null;
  const end = sel?.end_date ?? today;
  const sev = sel && card && P && card.wage_kind === 'gross' ? { k: severancePay({ start: sel.start_date, end, gross: Number(card.wage) }, P), i: noticePay({ start: sel.start_date, end, gross: Number(card.wage) }, P) } : null;

  return (
    <div>
      <PageHead title={tx('Employee salary card')} kicker={tx('Payroll · personal data: authorised users only')} />
      <PayNav at="/app/payroll/employees" />
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex gap-2"><input name="q" defaultValue={searchParams.q} placeholder={tx('Search emp. no., name')} className="input max-w-xs" /><button className="btn-ghost">{tx('Search')}</button></form>
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>{tx('Emp. no.')}</th><th>{tx('Full name')}</th><th>{tx('Hire date')}</th><th>{tx('Outflow')}</th><th className="num">{tx('Salary')}</th><th>TCKN</th><th>{tx('Occupation code')}</th><th>{tx('SGK file')}</th></tr></thead>
            <tbody>{list.slice(0, 200).map((e) => {
              const c = current(e.id);
              return (
                <tr key={e.id}>
                  <td className="code">{e.reg_no}</td>
                  <td><Link href={`/app/payroll/employees?id=${e.id}`} scroll={false} className="text-gold hover:underline">{e.first_name} {e.last_name}</Link></td>
                  <td>{fmtDate(e.start_date)}</td><td>{e.end_date ? fmtDate(e.end_date) : '—'}</td>
                  <td className="num">{c ? `${tl(c.wage)} ${c.wage_kind === 'net' ? 'net' : tx('gross')}` : <span className="text-warn">{tx('no card')}</span>}</td>
                  <td className="code">{c?.tckn ? `${c.tckn.slice(0, 3)}•••••${c.tckn.slice(8)}` : '—'}</td>
                  <td className="code">{c?.occupation_code ?? '—'}</td>
                  <td className="text-[12px]">{c && <a className="text-gold hover:underline" href={`/app/payroll/file?tur=giris&emp=${e.id}`}>{tx('Hire date')}</a>}{c && e.end_date && <> · <a className="text-gold hover:underline" href={`/app/payroll/file?tur=cikis&emp=${e.id}&neden=04`}>{tx('Outflow')}</a></>}</td>
                </tr>);
            })}</tbody>
          </table>
          {list.length > 200 && <p className="border-t border-border px-4 py-2.5 text-[12px] text-muted">{tx('Showing the first {n} of {total}. Search to narrow the list.', { n: 200, total: list.length })}</p>}
          {!list.length && <Empty compact title={tx('No employees')} text={tx('Employee cards are opened on the Human Resources screen.')} />}
        </div>
      </div>

      {sel && (
        <SidePanel title={`${sel.first_name} ${sel.last_name}`} sub={tx('Adding a new dated line keeps the salary history')} close="/app/payroll/employees">
          <form action={savePayCard} className="grid gap-3 sm:grid-cols-2" key={sel.id}>
            <input type="hidden" name="employee_id" value={sel.id} />
            <Field label={tx('Effective from')} required><input name="valid_from" type="date" required defaultValue={card?.valid_from ?? sel.start_date} className="input" /></Field>
            <Field label={tx('Salary type')}><select name="wage_kind" defaultValue={card?.wage_kind ?? 'gross'} className="input"><option value="gross">{tx('Gross')}</option><option value="net">{tx('Net (payroll converts to gross)')}</option></select></Field>
            <Field label={tx('Monthly salary')} required><input name="wage" required inputMode="decimal" defaultValue={numberInput(card?.wage)} className="input" /></Field>
            <Field label="TCKN"><input name="tckn" inputMode="numeric" maxLength={11} defaultValue={card?.tckn ?? ''} className="input" disabled={!canManage} /></Field>
            <Field label={tx('SGK registration no.')}><input name="sgk_no" defaultValue={card?.sgk_no ?? ''} className="input" /></Field>
            <Field label={tx('Occupation code')} hint={tx('e.g. 7112.01')}><input name="occupation_code" defaultValue={card?.occupation_code ?? ''} className="input" /></Field>
            <Field label="IBAN"><input name="iban" defaultValue={card?.iban ?? ''} placeholder="TR.." className="input" /></Field>
            <Field label={tx('SGK document type')}><input name="sgk_doc_type" defaultValue={card?.sgk_doc_type ?? '01'} maxLength={2} className="input" /></Field>
            <Field label={tx('Note')} wide><input name="note" defaultValue={card?.note ?? ''} className="input" /></Field>
            {canManage && <button className="btn-gold sm:col-span-2">{tx('Save')}</button>}
          </form>
          <p className="mt-5 text-[14px] font-semibold">{tx('Salary history')}</p>
          <ul className="mt-1 divide-y divide-border text-[13px]">{(cards ?? []).filter((c) => c.employee_id === sel.id).map((c) => (
            <li key={c.id} className="flex justify-between py-1.5"><span>{fmtDate(c.valid_from)}</span><span className="num">{tl(c.wage)} {c.wage_kind === 'net' ? 'net' : tx('gross')}</span></li>))}</ul>
          {sev && (
            <div className="mt-5">
              <Props title={tx('Severance and notice ({a})', { a: sel.end_date ? tx('as of termination date') : tx('as of today') })} rows={[
                [tx('Length of service'), tx('{days} days', { days: sev.k.days })],
                [tx('Severance pay'), sev.k.eligible ? tx('{gross} gross · net {net}{c}', { gross: tl(sev.k.gross), net: tl(sev.k.net), c: sev.k.capped ? ' (tavandan)' : '' }) : tx('less than 1 year: not eligible')],
                [tx('Notice'), tx('{weeks} weeks · {gross} gross · net {net}', { weeks: sev.i.weeks, gross: tl(sev.i.gross), net: tl(sev.i.net) })],
              ]} />
            </div>
          )}
          {sel.end_date && card && (
            <form action="/app/payroll/file" className="mt-5 flex flex-wrap items-end gap-2">
              <input type="hidden" name="tur" value="cikis" /><input type="hidden" name="emp" value={sel.id} />
              <Field label={tx('Reason for leaving')}><select name="neden" className="input" defaultValue="04">{EXIT_REASONS.map(([c, l]) => <option key={c} value={c}>{c} · {l}</option>)}</select></Field>
              <button className="btn-ghost">{tx('Download exit notification')}</button>
            </form>
          )}
        </SidePanel>
      )}
    </div>
  );
}
