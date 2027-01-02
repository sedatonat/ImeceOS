'use client';
import { useEffect, useState } from 'react';
import { clock } from '@/lib/supplier';

/** Seconds that are left of `left`, which was true at `at`. */
export function useLeft(left: number | undefined, at: number, run: boolean) {
  const [now, set] = useState(at);
  useEffect(() => { set(performance.now()); if (!run) return; const t = setInterval(() => set(performance.now()), 200); return () => clearInterval(t); }, [at, run]);
  return left == null ? null : run ? Math.max(0, left - Math.max(0, now - at) / 1000) : left;
}
/** `zero`: what stands there once the time is up and the auction still runs (an end nobody knows). */
export const Left = ({ left, at, run, className = '', zero }: { left?: number; at: number; run: boolean; className?: string; zero?: string }) => { const s = useLeft(left, at, run); return <b suppressHydrationWarning className={`tabular-nums ${s !== null && s <= 120 && run ? 'text-[#ffb39a]' : ''} ${run ? '' : 'opacity-60'} ${className}`}>{s === null ? '—' : zero && s <= 0 && run ? zero : clock(s)}</b>; };
/** How much of the time is used up. */
export const Track = ({ left, of, at, run }: { left?: number; of: number; at: number; run: boolean }) => { const s = useLeft(left, at, run) ?? 0; return <span aria-hidden className="my-2 block h-1.5 overflow-hidden rounded-full bg-white/15"><i suppressHydrationWarning className={`block h-full rounded-full ${s <= 120 ? 'bg-[#ff7033]' : 'bg-white/80'}`} style={{ width: `${Math.min(100, (100 * s) / Math.max(1, of))}%` }} /></span>; };
