import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Section, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { weekday } from '@/lib/holidays';
import { removeHoliday, saveHoliday, saveWorkWeek } from '../actions';
import { tx } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';

/** Public holiday calendar and work week: leave days are calculated from these. */
export default async function Holidays(props: { searchParams: Promise<{ yil?: string; id?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const thisYear = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }).slice(0, 4);
  const yil = /^\d{4}$/.test(searchParams.yil ?? '') ? searchParams.yil! : thisYear;
  const [{ data: can }, { data: rows }, { data: set }, { data: all }] = await Promise.all([
    supabase.rpc('has_perm', { p_org: org, p_key: 'hr.holidays.change' }),
    supabase.from('hr_holidays').select('*').gte('day', `${yil}-01-01`).lte('day', `${yil}-12-31`).order('day'),
    supabase.from('hr_settings').select('saturday_workday').maybeSingle(),
    supabase.from('hr_holidays').select('day'),
  ]);
  const years = Array.from(new Set([thisYear, String(Number(thisYear) + 1), ...(all ?? []).map((h) => h.day.slice(0, 4))])).sort();
  const sel = (rows ?? []).find((h) => h.id === searchParams.id);
  const unchecked = (rows ?? []).filter((h) => h.needs_check).length;
  return (
    <div>
      <PageHead title={tx('Public holiday calendar')} kicker={tx('Human Resources')}>
        <Link href="/app/hr" className="btn-ghost">{tx('← Employees and leave')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <Section title={tx('Work week')} sub={tx('Sunday is never counted in leave days; Saturday is counted according to this setting.')}>
          {can ? (
            <form action={saveWorkWeek} className="flex flex-wrap items-center gap-3 text-[14px]">
              <label className="flex items-center gap-2"><input type="checkbox" name="saturday_workday" defaultChecked={set?.saturday_workday ?? true} /> {tx('Saturday is a working day')}</label>
              <button className="btn-ghost">{tx('Save')}</button>
            </form>
          ) : <p className="text-[14px]">{tx('Saturday {a}.', { a: set?.saturday_workday ?? true ? tx('counts as a working day') : tx('does not count as a working day') })}</p>}
        </Section>

        <StatusTabs cur={yil} href={(k) => `/app/hr/holidays?yil=${k}`} tabs={years.map((y) => ({ k: y, l: y }))} />
        {unchecked > 0 && (
          <p className="rounded-xl border border-warn/40 bg-warn/10 px-4 py-2 text-[13px] text-warn">
            {tx('The dates of {unchecked} days are calculated (religious holidays). Verify with the Diyanet calendar and the Official Gazette and remove the “to be verified” mark.', { unchecked })}
          </p>)}
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>{tx('Date')}</th><th>{tx('Day')}</th><th>{tx('Name')}</th><th>{tx('Duration')}</th><th /></tr></thead>
            <tbody>{(rows ?? []).map((h) => (
              <tr key={h.id}>
                <td className="whitespace-nowrap">{fmtDay(h.day)}</td><td>{weekday(h.day)}</td>
                <td>{h.name}{h.needs_check && <span className="ms-2"><Pill tone="warn" dot={false}>{tx('To be verified')}</Pill></span>}</td>
                <td>{h.half_day ? tx('Half day') : tx('Full day')}</td>
                <td>{can && (
                  <div className="flex justify-end gap-2">
                    <Link href={`/app/hr/holidays?yil=${yil}&id=${h.id}`} className="btn-ghost !py-1 text-[12px]">{tx('Edit')}</Link>
                    <form action={removeHoliday}><input type="hidden" name="id" value={h.id} /><DeleteButton what={h.name} className="btn-danger !py-1 text-[12px]">{tx('Delete')}</DeleteButton></form>
                  </div>)}</td>
              </tr>))}</tbody>
          </table>
          {!(rows ?? []).length && <Empty compact title={tx('No holidays entered for {yil}', { yil })} />}
        </div>

        {can && (
          <Section title={sel ? tx('Edit holiday') : tx('Add holiday')} sub={tx('Company holidays or the new year\'s public holidays are entered here.')}>
            <form action={saveHoliday} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end" key={sel?.id ?? 'yeni'}>
              {sel && <input type="hidden" name="id" value={sel.id} />}
              <Field label={tx('Date')} required><DateField name="day" defaultValue={sel?.day ?? ''} required /></Field>
              <Field label={tx('Name')} required><input name="name" defaultValue={sel?.name ?? ''} required className="input" /></Field>
              <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" name="half_day" defaultChecked={sel?.half_day ?? false} /> {tx('Half day (eve)')}</label>
              <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" name="needs_check" defaultChecked={sel?.needs_check ?? false} /> {tx('To be verified')}</label>
              <div className="flex gap-2"><button className="btn-gold">{tx('Save')}</button>{sel && <Link href={`/app/hr/holidays?yil=${yil}`} className="btn-ghost">{tx('Cancel')}</Link>}</div>
            </form>
          </Section>)}
      </div>
    </div>
  );
}
