'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** Fetches full codes and label numbers batch after batch until none is left. */
export default function FillSiteCodes({ waiting, label, busy }: { waiting: number; label: string; busy: string }) {
  const [left, setLeft] = useState<number | null>(null), [error, setError] = useState('');
  const router = useRouter();
  async function run() {
    setError(''); setLeft(waiting);
    for (;;) {
      const res = await fetch('/api/stock-codes/site', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => null);
      const d = await res?.json().catch(() => null);
      if (!res?.ok || !d) { setError(d?.error ?? '…'); break; }
      setLeft(d.left);
      if (!d.left || !(d.done + d.missing)) break;
    }
    setLeft(null); router.refresh();
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" className="btn-ghost !py-1" disabled={left !== null} onClick={run}>{left === null ? label : `${busy} ${left}`}</button>
      {error && <span role="alert" className="text-[12px] text-danger">{error}</span>}
    </div>
  );
}
