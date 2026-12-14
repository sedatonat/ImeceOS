'use client';
import { useState } from 'react';
import { earlierLotExists, fefoOrder } from '@/lib/expiry';
import { tx } from '@/lib/tx';

export type FefoOption = { value: string; label: string; key: string; expiry_date: string | null };

/** Stock line picker for issues (W3-11): earliest use-by date first (FEFO); warns when a lot of the same material expires earlier. */
export default function FefoSelect({ name, options }: { name: string; options: FefoOption[] }) {
  const sorted = fefoOrder(options);
  const [cur, setCur] = useState(sorted[0]?.value ?? '');
  const chosen = sorted.find((o) => o.value === cur);
  const warn = !!chosen && earlierLotExists(chosen, sorted, (a, b) => a.key === b.key);
  return (
    <>
      <select name={name} required className="input" value={cur} onChange={(e) => setCur(e.target.value)} aria-label={tx('First expired, first out (FEFO)')}>
        {sorted.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {warn && <p className="rounded-lg border border-warn/50 bg-warn/10 px-2 py-1 text-[12px] text-warn">{tx('A lot that expires earlier exists')}</p>}
    </>
  );
}
