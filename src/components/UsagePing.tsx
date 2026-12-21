'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Signed-in people: which screen was opened and how long the person really worked on it.
 *  One "beat" is sent every 30 seconds, only while the tab is in front and there was a click, key or scroll in the last minute. */
export default function UsagePing() {
  const path = usePathname();
  useEffect(() => {
    const send = (k: 'view' | 'beat', n = 0) => void fetch('/api/usage', { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ p: location.pathname, k, n }) }).catch(() => {});
    send('view');
    let last = Date.now();
    const touch = () => { last = Date.now(); };
    const events = ['pointerdown', 'keydown', 'scroll', 'wheel'] as const;
    events.forEach((e) => addEventListener(e, touch, { passive: true, capture: true }));
    const timer = setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - last < 60_000) send('beat', 30); }, 30_000);
    return () => { clearInterval(timer); events.forEach((e) => removeEventListener(e, touch, { capture: true })); };
  }, [path]);
  return null;
}
