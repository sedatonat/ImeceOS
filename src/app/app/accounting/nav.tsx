import Link from 'next/link';
import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Empty } from '@/components/ui';
import DateField from '@/components/DateField';
import { tx, L as labels } from '@/lib/tx';

const L: [string, string][] = labels([
  ['/app/accounting', 'Summary'], ['/app/accounting/entries', 'Entries'], ['/app/accounting/ledger', 'General ledger'], ['/app/accounting/trial-balance', 'Trial balance'],
  ['/app/accounting/accounts', 'Accounts'], ['/app/accounting/sales', 'Sales invoices'], ['/app/accounting/collections', 'Collection'], ['/app/accounting/follow-up', 'Late clients'],
  ['/app/accounting/bank', 'Bank · cash'], ['/app/accounting/statements', 'Bank statement'], ['/app/accounting/taxes', 'Tax calendar'], ['/app/accounting/reports', 'Balance sheet · income statement'], ['/app/accounting/chart-of-accounts', 'Chart of accounts'],
  ['/app/accounting/assets', 'Fixed assets'], ['/app/accounting/month-end', 'Month end'], ['/app/accounting/periods', 'Periods'],
]);

/** Accounting sub-navigation: underlined tabs, scrolls horizontally on phones. */
export function AccNav({ at }: { at: string }) {
  return (
    <nav className="tabrow gap-1 border-b border-border px-4 sm:px-6">
      {L.map(([h, l]) => <Link key={h} href={h} className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] transition ${at === h ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
    </nav>
  );
}

/** Without permission, says what it is and whom to ask. */
export function NoAccess({ what = tx('view accounting records') }: { what?: string }) {
  return <div className="p-4 sm:p-6"><Empty icon={Lock} title={tx('You do not have permission for this screen')} text={<>{tx('Required permission: {what}. Your organisation admin can', { what })} <b>{tx('Accounting')}</b> {tx('grant you the profile.')}</>} /></div>;
}

/** Date range filter (GET form). */
export function RangeBar({ from, to, children }: { from: string; to: string; children?: ReactNode }) {
  return (
    <form className="flex flex-wrap items-end gap-2">
      <label className="text-[11px] text-muted">{tx('Start')}<DateField name="bas" defaultValue={from} className="input !w-40" /></label>
      <label className="text-[11px] text-muted">{tx('End')}<DateField name="bit" defaultValue={to} className="input !w-40" /></label>
      {children}
      <button className="btn-ghost">{tx('Show')}</button>
    </form>
  );
}
