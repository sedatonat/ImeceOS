import { PageHead } from '@/components/Shell';
import { Empty, Section, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { accPerms } from '@/lib/accounting';
import { AccNav, NoAccess } from '../nav';
import { closeYear, openYear, setPeriod } from '../actions';
import ConfirmButton from '@/components/ConfirmButton';
import { tx, L } from '@/lib/tx';
import { todayIst } from '@/lib/day';

const AY = L(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);

/** Fiscal year and monthly periods. No invoice, progress payment, payment, collection or entry can be written to a closed period. Reopening needs a reason. */
export default async function Donemler() {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.close) return <div><PageHead title={tx('Periods')} /><NoAccess /></div>;
  const [{ data: years }, { data: periods }, { data: closings }] = await Promise.all([
    supabase.from('acc_fiscal_years').select('*').order('year', { ascending: false }),
    supabase.from('acc_periods').select('*').order('start_date'),
    supabase.from('acc_journals').select('id, source_id').eq('kind', 'closing').is('reversed_by', null),
  ]);
  const closing = new Map((closings ?? []).map((c: any) => [c.source_id, c.id]));
  const next = Math.max(Number(todayIst().slice(0, 4)), ...(years ?? []).map((y: any) => y.year + 1));
  const Toggle = ({ table, row }: { table: 'year' | 'period'; row: any }) => row.status === 'open'
    ? (P.close ? <form action={setPeriod}><input type="hidden" name="table" value={table} /><input type="hidden" name="id" value={row.id} /><input type="hidden" name="to" value="closed" /><button className="btn-ghost !py-1 text-[12px]">{tx('Close')}</button></form> : null)
    : (P.reopen ? <details><summary className="cursor-pointer text-[12px] text-muted hover:text-ink">{tx('Reopen')}</summary>
      <form action={setPeriod} className="mt-1 flex gap-1"><input type="hidden" name="table" value={table} /><input type="hidden" name="id" value={row.id} /><input type="hidden" name="to" value="open" />
        <input name="reason" required placeholder={tx('Reason')} className="input !w-40 !py-1" /><button className="btn-danger !py-1 text-[12px]">{tx('Open period')}</button></form></details> : null);
  return (
    <div>
      <PageHead title={tx('Fiscal year and periods')} kicker={tx('Accounting · period lock')}
        sub={tx('No invoice, progress payment, payment, client progress payment, expense, sales invoice, collection or entry can be dated within a closed month; records on those dates cannot be changed. Closing requires the \'Close period\' permission; reopening requires the separate \'Reopen period\' permission and a reason.')}>
        {P.close && <form action={openYear}><input type="hidden" name="year" value={next} /><button className="btn-gold">{tx('Open fiscal year {next}', { next })}</button></form>}
      </PageHead>
      <AccNav at="/app/accounting/periods" />
      <div className="space-y-4 p-4 sm:p-6">
        {!(years ?? []).length && <Empty title={tx('No fiscal year')} text={tx('The year opens automatically with the first record, or open it with the button in the header.')} />}
        {(years ?? []).map((y: any) => (
          <Section key={y.id} title={tx('Fiscal year {year}', { year: y.year })} sub={`${fmtDate(y.start_date)} – ${fmtDate(y.end_date)}${y.reopen_reason ? tx(' · last reopening reason: {reopen_reason}', { reopen_reason: y.reopen_reason }) : ''}`}
            action={<div className="flex items-center gap-2">{P.close && y.status === 'open' && (closing.get(y.id)
              ? <a href={`/app/accounting/entries/${closing.get(y.id)}`} className="text-[12px] text-gold">{tx('Closing entry →')}</a>
              : <form action={closeYear}><input type="hidden" name="year" value={y.year} /><ConfirmButton className="btn-ghost !py-1 text-[12px]" title={tx('{year} year-end closing', { year: y.year })} message={tx('The year balances of class 6 and 7 accounts are closed and the result is posted to 590 / 591. Enter final records such as the tax provision first. Can be undone with a reversal if needed.')}>{tx('Closing entry')}</ConfirmButton></form>)}<StatusPill s={y.status === 'open' ? 'approved' : 'closed'} label={y.status === 'open' ? tx('Open') : tx('Closed')} /><Toggle table="year" row={y} /></div>} pad={false}>
            <div className="overflow-x-auto"><table className="tbl min-w-full">
              <thead><tr><th>{tx('Period')}</th><th>{tx('Date')}</th><th>{tx('Status')}</th><th>{tx('Last action')}</th><th /></tr></thead>
              <tbody>{(periods ?? []).filter((p: any) => p.fiscal_year_id === y.id).map((p: any) => (
                <tr key={p.id}>
                  <td className="font-medium">{String(p.period_no).padStart(2, '0')} · {AY[p.period_no - 1]}</td>
                  <td className="whitespace-nowrap">{fmtDate(p.start_date)} – {fmtDate(p.end_date)}</td>
                  <td><StatusPill s={p.status === 'open' ? 'approved' : 'closed'} label={p.status === 'open' ? tx('Open') : tx('Closed')} /></td>
                  <td className="text-[12px] text-muted">{p.reopened_at && (!p.closed_at || p.reopened_at > p.closed_at) ? tx('Reopened {reopened_at} · {b}', { reopened_at: fmtDateTime(p.reopened_at), b: p.reopen_reason ?? '' }) : p.closed_at ? tx('Closed {closed_at}', { closed_at: fmtDateTime(p.closed_at) }) : '—'}</td>
                  <td>{y.status === 'open' && <Toggle table="period" row={p} />}</td>
                </tr>))}</tbody>
            </table></div>
          </Section>))}
      </div>
    </div>
  );
}
