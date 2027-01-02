'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { Live } from '@/lib/auction';
import { trial } from '@/lib/practice';
import { tx } from '@/lib/tx';
import Auction, { type Source } from './Auction';

/** The same page with three invented firms, for those who have never bid before. Nothing leaves the browser. */
export default function Practice({ a }: { a: Live }) {
  const [run, setRun] = useState<{ first: Live; source: Source; n: number } | null>(null), close = useRef<HTMLButtonElement>(null);
  const start = () => { const t = trial(a); setRun((r) => ({ first: t.read(), source: { read: async () => t.read(), bid: async (_, amount) => t.put(amount) }, n: (r?.n ?? 0) + 1 })); };
  useEffect(() => { if (!run) return; close.current?.focus(); const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setRun(null); }, before = document.body.style.overflow; document.body.style.overflow = 'hidden'; window.addEventListener('keydown', esc); return () => { document.body.style.overflow = before; window.removeEventListener('keydown', esc); }; }, [run]);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 basis-56 text-muted">{tx('First time? Try it for three minutes against three invented firms. Nothing is sent.')}</p><button type="button" className="btn-ghost min-h-[44px]" onClick={start}>{tx('Trial auction')}</button></div>
      {run && createPortal(
        <div role="dialog" aria-modal="true" aria-label={tx('Trial auction')} className="fixed inset-0 z-[60] overflow-y-auto bg-canvas px-3 py-4 sm:px-8">
          <div className="mx-auto mb-4 flex max-w-[1060px] flex-wrap items-center gap-3 rounded-lg bg-warn/20 px-4 py-2.5"><p className="min-w-0 flex-1 basis-56"><b className="font-semibold">{tx('Trial auction')}.</b> {tx('The firms and the amounts are invented. Nothing is sent.')}</p><button type="button" className="btn-ghost" onClick={start}>{tx('Start again')}</button><button ref={close} type="button" className="btn-ghost gap-1.5" onClick={() => setRun(null)}><X size={15} aria-hidden />{tx('Close')}</button></div>
          <Auction key={run.n} first={run.first} source={run.source} lines={[]} end={() => {}} trial />
        </div>, document.body)}
    </>
  );
}
