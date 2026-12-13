'use client';
import { useEffect, useRef } from 'react';

// Cloudflare Turnstile (bot koruması). Site anahtarı herkese açıktır; gizli anahtar yalnız Supabase'dedir.
// Anahtar tanımlı değilse hiçbir şey göstermez ve giriş doğrulamasız çalışır.
export const CAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '';

declare global { interface Window { turnstile?: any; onTurnstileLoad?: () => void } }

export default function Captcha({ onToken, compact = false }: { onToken: (t: string | undefined) => void; compact?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!CAPTCHA_SITE_KEY || !box.current) return;
    let id: string | undefined;
    const draw = () => {
      if (!box.current || !window.turnstile) return;
      id = window.turnstile.render(box.current, {
        sitekey: CAPTCHA_SITE_KEY, theme: 'dark', size: compact ? 'compact' : 'flexible', language: 'tr',
        callback: (t: string) => onToken(t), 'expired-callback': () => onToken(undefined), 'error-callback': () => onToken(undefined),
      });
    };
    if (window.turnstile) draw();
    else {
      window.onTurnstileLoad = draw;
      if (!document.getElementById('cf-turnstile')) {
        const s = document.createElement('script');
        s.id = 'cf-turnstile'; s.async = true;
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad&render=explicit';
        document.head.appendChild(s);
      }
    }
    return () => { if (id && window.turnstile) window.turnstile.remove(id); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!CAPTCHA_SITE_KEY) return null;
  return <div ref={box} className="min-h-[65px]" />;
}
