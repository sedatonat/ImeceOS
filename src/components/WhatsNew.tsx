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

/** Dock-style magnification: 1 at a distance, up to 1 + amp at the pointer. */
const fish = (d: number, sigma: number, amp: number) => 1 + amp * Math.exp(-(d * d) / (2 * sigma * sigma));
const ROW = 26;

/** Left side of the dialog: years, then the days of the chosen year. Every release stays reachable, however old. */
function Timeline({ sel, onPick }: { sel: number; onPick: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [ptr, setPtr] = useState<{ x: number; y: number } | null>(null);
  const [year, setYear] = useState<string | null>(null);
  const [off, setOff] = useState(0);
  const years = Array.from(new Set(RELEASES.map((r) => r.date.slice(0, 4))));
  const shown = year ?? RELEASES[sel]?.date.slice(0, 4) ?? years[0];
  const days = RELEASES.map((r, i) => ({ r, i })).filter((x) => x.r.date.startsWith(shown));
  const maxOff = Math.max(0, days.length * ROW - (box.current?.clientHeight ?? 400) + 40);
  const onMove = (e: React.MouseEvent) => { const b = box.current!.getBoundingClientRect(); setPtr({ x: e.clientX - b.left, y: e.clientY - b.top }); };
  const inYears = ptr !== null && ptr.x < 64;
  return (
    <div ref={box} onMouseMove={onMove} onMouseLeave={() => setPtr(null)}
      onWheel={(e) => setOff((o) => Math.max(0, Math.min(maxOff, o + e.deltaY * 0.5)))}
      className="relative h-full select-none overflow-hidden">
      <div className="absolute inset-y-0 left-16 w-px bg-border" />
      {years.map((y, k) => {
        const top = 12 + k * ROW;
        const s = y === shown ? 1.3 : inYears ? fish(top + 10 - ptr!.y, 22, 0.7) : 1;
        return (
          <button key={y} type="button" onClick={() => { setYear(y); setOff(0); onPick(RELEASES.findIndex((r) => r.date.startsWith(y))); }}
            style={{ top, transform: `scale(${s})`, transformOrigin: '0 50%' }}
            className={`absolute left-3 text-[13px] font-semibold transition-transform duration-75 ${y === shown ? 'text-gold' : 'text-ink'}`}>{y}</button>);
      })}
      {days.map(({ r, i }, k) => {
        const top = 12 + k * ROW - off;
        const s = i === sel ? 1.3 : ptr !== null && !inYears ? fish(top + 10 - ptr.y, 26, 0.8) : 1;
        return (
          <button key={r.rev} type="button" onClick={() => onPick(i)}
            style={{ top, transform: `scale(${s})`, transformOrigin: '76px 50%' }}
            className={`absolute left-0 whitespace-nowrap pl-[76px] text-[12px] transition-transform duration-75 ${i === sel ? 'font-semibold text-gold' : 'text-muted hover:text-ink'}`}>
            {dayLabel(r.date, false)}</button>);
      })}
    </div>
  );
}

export function WhatsNewDialog() {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const dlg = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const pick = (i: number) => {
    setSel(i);
    const el = listRef.current?.querySelector<HTMLElement>(`[data-i="${i}"]`);
    if (el && listRef.current) listRef.current.scrollTo({ top: el.offsetTop - listRef.current.offsetTop, behavior: 'smooth' });
  };
  const onScroll = () => {
    const ol = listRef.current;
    if (!ol) return;
    const items = Array.from(ol.querySelectorAll<HTMLElement>('[data-i]'));
    const at = items.find((el) => el.offsetTop - ol.offsetTop + el.offsetHeight > ol.scrollTop + 8);
    if (at) setSel(Number(at.dataset.i));
  };
  useEffect(() => {
    listeners.add(setOpen);
    return () => { listeners.delete(setOpen); };
  }, []);
  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open) { setSel(0); if (!d.open) d.showModal(); writeSeen(latestRev()); } else if (d.open) d.close();
  }, [open]);
  const close = () => setOpen(false);
  return (
    <dialog ref={dlg} aria-labelledby="whats-new-t" onClose={close} onCancel={close}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      className="w-[min(94vw,780px)] rounded-2xl border border-border bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/50">
      <p id="whats-new-t" className="px-5 pb-3 pt-5 text-[16px] font-semibold">{tx("What's new")}</p>
      <div className="grid h-[min(70vh,520px)] grid-cols-1 border-t border-border sm:grid-cols-[200px_minmax(0,1fr)]">
        <div className="hidden border-e border-border bg-canvas/40 sm:block">{open && <Timeline sel={sel} onPick={pick} />}</div>
        <ol ref={listRef} onScroll={onScroll} className="relative space-y-3 overflow-y-auto p-5">
          {RELEASES.map((r, i) => (
            <li key={r.rev} data-i={i} className="border-t border-border pt-3 first:border-t-0 first:pt-0">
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
