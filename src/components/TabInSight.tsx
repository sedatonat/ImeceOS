'use client';
import { useEffect, useRef } from 'react';

/** Brings the open tab of a tab row into sight: on a phone it could stand beyond the edge. */
export default function TabInSight({ cur }: { cur: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const row = mark.current?.parentElement, tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
    const a = row.getBoundingClientRect(), b = tab.getBoundingClientRect();
    row.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
  }, [cur]);
  return <span ref={mark} hidden />;
}
