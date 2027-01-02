'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clock } from '@/lib/supplier';

/** Seconds left by the clock of the database, counted down here. At zero the page asks the server what happened. */
export default function Ticking({ left, stopped = false }: { left: number; stopped?: boolean }) {
  const [s, set] = useState(left), router = useRouter(), asked = useRef(false);
  useEffect(() => {
    set(left); asked.current = false;
    if (stopped) return;
    const end = performance.now() + left * 1000, t = setInterval(() => {
      const rest = Math.max(0, (end - performance.now()) / 1000);
      set(rest);
      if (rest <= 0 && !asked.current) { asked.current = true; setTimeout(() => router.refresh(), 3500); }
    }, 250);
    return () => clearInterval(t);
  }, [left, stopped, router]);
  return <span className="tabular-nums" suppressHydrationWarning>{clock(s)}</span>;
}
