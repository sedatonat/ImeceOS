'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BarChart3, CalendarDays, Columns3, GanttChart, Globe, List, ListTodo, MoreHorizontal } from 'lucide-react';
import { tx } from '@/lib/tx';

/** Space tabs (Jira: Summary · Board · List · Calendar · Timeline · Reports …) and the space ••• menu. */
export function SpaceTabs({ k }: { k: string }) {
  const path = usePathname() ?? '';
  const base = `/app/tasks/s/${k}`;
  const tabs: [string, string, any][] = [
    ['summary', tx('Summary'), Globe], ['', tx('Board'), Columns3], ['list', tx('List'), List], ['calendar', tx('Calendar'), CalendarDays],
    ['timeline', tx('Timeline'), GanttChart], ['reports', tx('Reports'), BarChart3], ['meetings', tx('Meetings'), ListTodo],
  ];
  const at = (t: string) => (t === '' ? path === base || path.startsWith(`${base}/board`) : path.startsWith(`${base}/${t}`));
  return (
    <nav className="flex gap-0.5 overflow-x-auto px-4 sm:px-6">
      {tabs.map(([t, l, I]) => (
        <Link key={t || 'board'} href={t ? `${base}/${t}` : base} className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2 text-[13px] ${at(t) ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
          <I size={14} />{l}
        </Link>))}
    </nav>
  );
}

export function SpaceMore({ k, canAdmin }: { k: string; canAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const c = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', c);
    return () => document.removeEventListener('pointerdown', c);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-label={tx('Space actions')} className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-surface hover:text-ink"><MoreHorizontal size={16} /></button>
      {open && (
        <div className="absolute start-0 top-full z-40 mt-1 w-56 rounded-xl border border-border bg-surface p-1.5 text-[13px] shadow-2xl">
          <Link href={`/app/tasks/s/${k}/settings`} className="block rounded-lg px-2 py-1.5 hover:bg-surface-2">{tx('Space settings')}</Link>
          <Link href={`/app/tasks/s/${k}/board/settings`} className="block rounded-lg px-2 py-1.5 hover:bg-surface-2">{tx('Board settings')}</Link>
          {!canAdmin && <p className="px-2 pt-1 text-[11px] text-muted">{tx('Changes need the space lead / admin; settings open read-only.')}</p>}
        </div>)}
    </div>
  );
}
