'use client';
import { tx } from '@/lib/tx';
import { useEffect, useState, useTransition } from 'react';
import { BellRing, BellOff, Send, Smartphone } from 'lucide-react';
import { savePushSub, removePushSub, testPush } from '../../notifications/actions';

type St = 'checking' | 'unsupported' | 'ios-install' | 'nokey' | 'denied' | 'off' | 'on';
const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';

function b64(k: string) {
  const p = '='.repeat((4 - (k.length % 4)) % 4);
  const raw = atob((k + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
function label() {
  const u = navigator.userAgent;
  const dev = /iPhone/.test(u) ? 'iPhone' : /iPad|Macintosh.*Mobile/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : tx('Device');
  const br = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : tx('Browser');
  return `${dev} · ${br}`;
}
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

/** Turns push notifications on/off on this device. Android, Windows, Mac: directly in the browser. iPhone/iPad: after Add to Home Screen. */
export default function PushToggle() {
  const [st, setSt] = useState<St>('checking');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => {
    (async () => {
      if (!KEY) return setSt('nokey');
      const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
      if (!ok) return setSt(isIOS() && !standalone() ? 'ios-install' : 'unsupported');
      if (Notification.permission === 'denied') return setSt('denied');
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const sub = await reg.pushManager.getSubscription();
      setSt(sub && Notification.permission === 'granted' ? 'on' : 'off');
      // If the server record was deleted (e.g. 410), register again
      if (sub && Notification.permission === 'granted') savePushSub(sub.toJSON() as any, label(), navigator.userAgent).catch(() => {});
    })().catch(() => setSt('unsupported'));
  }, []);

  const enable = () => start(async () => {
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setSt(perm === 'denied' ? 'denied' : 'off'); return; }
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(KEY) }));
      await savePushSub(sub.toJSON() as any, label(), navigator.userAgent);
      setSt('on');
      setMsg(tx('This device has been registered.'));
    } catch (e: any) { setMsg(e?.message || tx('Could not turn on.')); }
  });
  const disable = () => start(async () => {
    setMsg(null);
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await removePushSub(sub.endpoint); await sub.unsubscribe(); }
    setSt('off');
  });
  const test = () => start(async () => {
    const r = await testPush();
    setMsg(r.error ?? tx('Test notification sent to {n} devices.', { n: r.sent }));
  });

  const box = 'flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-2/40 p-3';
  if (st === 'checking') return <div className={box}><span className="text-[13px] text-muted">{tx('Checking this device…')}</span></div>;
  return (
    <div className={box}>
      <span className="grid h-10 w-10 place-items-center rounded-full border border-border">{st === 'on' ? <BellRing size={18} className="text-gold" /> : st === 'ios-install' ? <Smartphone size={18} /> : <BellOff size={18} className="text-muted" />}</span>
      <span className="min-w-0 flex-1 text-[13px]">
        <span className="block text-[14px] font-semibold">{tx('Push notifications on this device')} · {st === 'on' ? tx('on') : tx('off')}</span>
        <span className="block text-muted">
          {st === 'on' && tx('Phone / desktop notifications arrive in this browser. The “Push” column in preferences decides what is sent.')}
          {st === 'off' && tx('Turning it on makes the browser ask for permission. Notifications arrive even when the app is closed.')}
          {st === 'denied' && tx('Notification permission is blocked for this site. Allow it in the browser settings (lock icon in the address bar) and reload the page.')}
          {st === 'ios-install' && tx('On iPhone/iPad: in Safari use Share › Add to Home Screen, then open ImeceOS from the home screen icon and come to this page (iOS 16.4 and later).')}
          {st === 'unsupported' && tx('This browser does not support push notifications. Use a current version of Chrome, Edge, Firefox or Safari.')}
          {st === 'nokey' && tx('The push notification key (VAPID) is not configured on the server; it turns on once an administrator completes setup.')}
        </span>
        {msg && <span className="mt-1 block text-[12px]">{msg}</span>}
      </span>
      {st === 'off' && <button type="button" onClick={enable} disabled={busy} className="btn-gold">{tx('Turn on for this device')}</button>}
      {st === 'on' && <>
        <button type="button" onClick={test} disabled={busy} className="btn-ghost"><Send size={15} /> {tx('Send test')}</button>
        <button type="button" onClick={disable} disabled={busy} className="btn-ghost">{tx('Turn off')}</button>
      </>}
    </div>
  );
}
