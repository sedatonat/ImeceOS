import type { ReactNode } from 'react';
import Link from 'next/link';
import TabInSight from '@/components/TabInSight';
import { tx } from '@/lib/tx';

type Tab = [string, ReactNode];
/** In-record tabs: underlined, scroll horizontally on phones (U-09). `more` = tabs that are seldom needed: they open from one button at the end; the one that is open now stands in the row. */
export default function Tabs({ base, tabs, more = [], cur, keep }: { base: string; tabs: Tab[]; more?: Tab[]; cur: string; keep?: Record<string, string | undefined> }) {
  const q = (k: string) => {
    const p = new URLSearchParams();
    Object.entries(keep ?? {}).forEach(([a, b]) => b && p.set(a, b));
    p.set('sekme', k);
    return `${base}?${p.toString()}`;
  };
  const now = more.filter(([k]) => k === cur), rest = more.filter(([k]) => k !== cur);
  const row = [...tabs, ...now].map(([k, l]) => (
    <Link key={k} href={q(k)} scroll={false} aria-current={k === cur ? 'page' : undefined} className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] transition ${k === cur ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>
  ));
  if (!rest.length) return <nav className="tabrow gap-1 border-b border-border px-4 sm:px-6">{row}<TabInSight cur={cur} /></nav>;
  return (
    <nav className="flex items-end border-b border-border px-4 sm:px-6">
      <div className="tabrow min-w-0 gap-1">{row}<TabInSight cur={cur} /></div>
      <details key={cur} className="relative shrink-0">
        <summary className="cursor-pointer list-none select-none whitespace-nowrap px-3 py-2.5 text-[13px] text-muted hover:text-ink">{tx('More')} · {rest.length} <span aria-hidden>▾</span></summary>
        <div className="card absolute end-0 z-30 mt-1 w-56 p-1.5 md:end-auto md:start-0">{rest.map(([k, l]) => <Link key={k} href={q(k)} scroll={false} className="block rounded-lg px-3 py-2 text-[13px] hover:bg-surface-2">{l}</Link>)}</div>
      </details>
    </nav>
  );
}
