'use client';
import { useState } from 'react';
import DateField from '@/components/DateField';
import { shelfLifeWarning } from '@/lib/expiry';
import { fmtDate } from '@/lib/format';
import { tx } from '@/lib/tx';

/** Use-by date on a receipt line (W3-11): yellow warning when it falls before the project end date. */
export default function ExpiryField({ projectEnd, name = 'expiry_date' }: { projectEnd?: string | null; name?: string }) {
  const [v, setV] = useState('');
  return (
    <>
      <DateField name={name} className="input" title={tx('Use-by date')} onChange={(e) => setV(e.target.value)} />
      {shelfLifeWarning(v, projectEnd) && <p className="rounded-lg border border-warn/50 bg-warn/10 px-2 py-1 text-[12px] text-warn">{tx('Use-by date is before the project end')} ({fmtDate(projectEnd)})</p>}
    </>
  );
}
