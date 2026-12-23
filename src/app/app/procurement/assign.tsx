'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { Buyer } from '@/lib/procurement';
import type { SupplyLine } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { assignBuyer } from './actions';

/** Hands lines to another buyer and tells the outcome in one line of text. */
export function useAssign() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const assign = (lines: SupplyLine[], to: Buyer, then?: () => void) => {
    if (busy || !lines.length) return;
    start(async () => {
      const r = await assignBuyer(lines.map((l) => l.id), to.id);
      setNote({ text: r.error ?? tx('{n} lines are now with {name}.', { n: r.done, name: to.name }), bad: !!r.error });
      if (r.done) router.refresh();
      if (!r.error) then?.();
    });
  };
  return { assign, busy, note };
}

export const AssignNote = ({ note, busy }: { note: { text: string; bad: boolean } | null; busy: boolean }) => (
  <p role="status" className={`text-[13px] empty:hidden ${note?.bad && !busy ? 'text-danger' : 'text-muted'}`}>{busy ? tx('Saving…') : note?.text}</p>
);

export function BuyerSelect({ buyers, value, disabled, onPick }: { buyers: Buyer[]; value?: string | null; disabled?: boolean; onPick: (b: Buyer) => void }) {
  return (
    <select className="input" value={value ?? ''} disabled={disabled} aria-label={tx('Specialist')} onChange={(e) => { const b = buyers.find((x) => x.id === e.target.value); if (b) onPick(b); }}>
      <option value="" disabled>{tx('Unassigned')}</option>
      {buyers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
    </select>
  );
}
