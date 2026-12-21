'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Outside visitors only (the server skips signed-in staff): how far the page was read and where people click. */
export default function SiteTrack() {
  const path = usePathname();
  useEffect(() => {
    if (path !== '/') return; // the home page is the only page with a funnel and a click map
    let s: string | null = null, v: string | null = null;
    try { s = sessionStorage.getItem('visit_s'); v = localStorage.getItem('visit_v'); } catch { return; }
    if (!s || !v) return;
    const send = (body: object) => void fetch('/api/visit-event', { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ s, v, p: path, ...body }) }).catch(() => {});
    const device = innerWidth < 640 ? 'mobile' : innerWidth < 1100 && navigator.maxTouchPoints > 1 ? 'tablet' : 'desktop';
    let read = false;
    const onScroll = () => {
      const el = document.documentElement, room = el.scrollHeight - innerHeight;
      if (!read && (room <= 0 || scrollY / room >= 0.5)) { read = true; send({ k: 'scroll_50' }); }
    };
    const onClick = (e: MouseEvent) => {
      const el = document.documentElement, w = Math.max(el.scrollWidth, 1), h = Math.max(el.scrollHeight, 1);
      // Only the label of a button or link is kept; text in fields and paragraphs never is.
      const t = (e.target as Element | null)?.closest?.('a, button')?.textContent ?? '';
      send({ t: 'click', x: Math.round(((e.pageX) / w) * 1000), y: Math.round(((e.pageY) / h) * 1000), d: device, g: t.trim().slice(0, 60) });
    };
    addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('click', onClick, true);
    return () => { removeEventListener('scroll', onScroll); document.removeEventListener('click', onClick, true); };
  }, [path]);
  return null;
}
