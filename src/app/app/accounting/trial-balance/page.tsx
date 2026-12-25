import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { accPerms, money, range } from '@/lib/accounting';
import { AccNav, NoAccess, RangeBar } from '../nav';
import { tx } from '@/lib/tx';

/** Trial balance: opening balance, period movement, closing balance. Main accounts or all accounts. */
export default async function Mizan({ searchParams: sp }: { searchParams: { bas?: string; bit?: string; seviye?: string; bos?: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view) return <div><PageHead title={tx('Trial balance')} /><NoAccess /></div>;
  const { from, to } = range(sp);
  const level = sp.seviye === '2' ? 2 : 1;
  const { data, error } = await supabase.rpc('acc_trial_balance', { p_from: from, p_to: to, p_level: level });
  const rows = ((data ?? []) as any[]).filter((r) => sp.bos === '1' || Math.abs(Number(r.close_debit) - Number(r.close_credit)) > 0.005 || Number(r.debit) || Number(r.credit));
  const sum = (k: string) => rows.reduce((a, r) => a + Number(r[k]), 0);
  const cls = (code: string) => code[0];
  const T = ['open_debit', 'open_credit', 'debit', 'credit', 'close_debit', 'close_credit'].map(sum);
  return (
    <div>
      <PageHead title={tx('Trial balance')} kicker={tx('Accounting · {a}', { a: level === 1 ? tx('main account') : tx('all accounts') })}
        sub={tx('Opening: all posted entries before the start date. Movement: debits and credits within the range. Balance: opening + movement. The totals of the four columns are always equal; if not, the database did not accept the entry.')}>
        <a href={`/app/accounting/entries/csv?bas=${from}&bit=${to}`} className="btn-ghost">{tx('Journal CSV')}</a>
      </PageHead>
      <AccNav at="/app/accounting/trial-balance" />
      <div className="space-y-3 p-4 sm:p-6">
        <RangeBar from={from} to={to}>
          <select name="seviye" defaultValue={String(level)} className="input !w-40"><option value="1">{tx('Main account (3 digits)')}</option><option value="2">{tx('All accounts')}</option></select>
          <label className="flex items-center gap-1.5 text-[12px] text-muted"><input type="checkbox" name="bos" value="1" defaultChecked={sp.bos === '1'} /> {tx('Show zero balances too')}</label>
        </RangeBar>
        {error && <p className="text-sm text-danger">{tx('Could not read the trial balance: {message}', { message: error.message })}</p>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead>
              <tr><th rowSpan={2}>{tx('GL account')}</th><th rowSpan={2}>{tx('Name')}</th><th colSpan={2} className="text-center">{tx('Opening')}</th><th colSpan={2} className="text-center">{tx('Movement')}</th><th colSpan={2} className="text-center">{tx('Balance')}</th></tr>
              <tr><th className="text-end">{tx('Debit')}</th><th className="text-end">{tx('Credit')}</th><th className="text-end">{tx('Debit')}</th><th className="text-end">{tx('Credit')}</th><th className="text-end">{tx('Debit')}</th><th className="text-end">{tx('Credit')}</th></tr>
            </thead>
            <tbody>{rows.map((r, i) => (
              <tr key={r.code} className={i > 0 && cls(rows[i - 1].code) !== cls(r.code) ? 'border-t-2 border-border' : ''}>
                <td><Link href={`/app/accounting/ledger?hesap=${encodeURIComponent(r.code)}&bas=${from}&bit=${to}`} className="code text-gold">{r.code}</Link></td>
                <td>{r.name}</td>
                {['open_debit', 'open_credit', 'debit', 'credit', 'close_debit', 'close_credit'].map((k) => <td key={k} className={`text-end tabular-nums ${k.startsWith('close') ? 'font-medium' : ''}`}>{money(r[k], true)}</td>)}
              </tr>))}</tbody>
            {rows.length > 0 && <tfoot><tr className="border-t-2 border-border font-semibold"><td colSpan={2}>{tx('Total')}</td>{T.map((v, i) => <td key={i} className="text-end tabular-nums">{money(v)}</td>)}</tr></tfoot>}
          </table>
          {!rows.length && <Empty compact title={tx('No movement in this range')} />}
        </div>
        {rows.length > 0 && (Math.abs(T[2] - T[3]) > 0.005 || Math.abs(T[4] - T[5]) > 0.005) && <p className="text-sm text-danger">{tx('Totals do not match: notify your organisation admin.')}</p>}
      </div>
    </div>
  );
}
