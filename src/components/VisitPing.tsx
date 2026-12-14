'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Tells our own counter which page was opened. No cookie: two random ids kept in the browser. */
export default function VisitPing() {
  const path = usePathname();
  useEffect(() => {
    try {
      const id = (store: Storage, key: string) => store.getItem(key) ?? (store.setItem(key, crypto.randomUUID()), store.getItem(key)!);
      // The referring site counts once, on the first page of the session.
      const first = !sessionStorage.getItem('visit_s');
      const from = first && document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
      const body = JSON.stringify({
        v: id(localStorage, 'visit_v'), s: id(sessionStorage, 'visit_s'), p: path,
        r: from === location.hostname.replace(/^www\./, '') ? '' : from,
        d: innerWidth < 640 ? 'mobile' : innerWidth < 1100 && navigator.maxTouchPoints > 1 ? 'tablet' : 'desktop',
      });
      void fetch('/api/visit', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
    } catch {
      /* Storage blocked: the visit is simply not counted. */
    }
  }, [path]);
  return null;
}
