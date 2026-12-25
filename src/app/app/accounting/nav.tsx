import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Empty } from '@/components/ui';
import DateField from '@/components/DateField';
import { tx } from '@/lib/tx';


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
