'use client';
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { tx, uiLocale } from '@/lib/tx';
import { RELEASES, latestRev, readSeen, shouldNotify, writeSeen, type Release } from '@/lib/release-notes';

/** "What's new": the one-time notice in the app shell and the list dialog (ported from Taakkul's content changes). */
const listeners = new Set<(open: boolean) => void>();

export function openWhatsNew() {
  for (const l of listeners) l(true);
}

function dayLabel(date: string, year = true): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(uiLocale(), year ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long' });
}

export function WhatsNewDialog() {
  const [open, setOpen] = useState(false);
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    listeners.add(setOpen);
    return () => { listeners.delete(setOpen); };
  }, []);
  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open) { if (!d.open) d.showModal(); writeSeen(latestRev()); } else if (d.open) d.close();
  }, [open]);
  const close = () => setOpen(false);
  return (
    <dialog ref={dlg} aria-labelledby="whats-new-t" onClose={close} onCancel={close}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      className="w-[min(92vw,520px)] rounded-2xl border border-border bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/50">
      <div className="max-h-[70vh] overflow-y-auto p-5">
        <p id="whats-new-t" className="text-[16px] font-semibold">{tx("What's new")}</p>
        <ol className="mt-3 space-y-3">
          {RELEASES.map((r) => (
            <li key={r.rev} className="border-t border-border pt-3 first:border-t-0 first:pt-0">
              <p className="text-[12px] font-semibold text-gold">{dayLabel(r.date)}</p>
              <p className="mt-0.5 text-[13px] leading-relaxed">{tx(r.note)}</p>
            </li>))}
        </ol>
      </div>
      <div className="flex justify-end border-t border-border bg-canvas/60 px-5 py-3">
        <button type="button" className="btn-gold" onClick={close} autoFocus>{tx('Done')}</button>
      </div>
    </dialog>
  );
}

/** Two lines: "Updated · 14 December", then the newest note and "See all ›". Shown once per new release. */
export function WhatsNewNotice() {
  const [item, setItem] = useState<Release | null>(null);
  useEffect(() => {
    const rev = latestRev();
    const seen = readSeen();
    if (shouldNotify(rev, seen)) setItem(RELEASES.find((r) => r.rev === rev) ?? RELEASES[0]);
    else if (seen === null || rev > seen) writeSeen(rev);
  }, []);
  if (!item) return null;
  const dismiss = () => { writeSeen(latestRev()); setItem(null); };
  return (
    <div role="status" className="mx-3 mt-3 flex items-start gap-2 rounded-xl border border-gold/50 bg-surface px-3 py-2 text-[13px] shadow-sm md:mx-6">
      <button type="button" onClick={() => { dismiss(); openWhatsNew(); }} className="min-w-0 flex-1 text-start">
        <b className="block text-gold">{tx('Updated · {date}', { date: dayLabel(item.date, false) })}</b>
        <span className="line-clamp-2 text-ink/90">{tx(item.note)}</span>
        <span className="font-semibold text-gold">{tx('See all')} ›</span>
      </button>
      <button type="button" onClick={dismiss} aria-label={tx('Close')} title={tx('Close')} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted hover:text-ink"><X size={15} /></button>
    </div>
  );
}
