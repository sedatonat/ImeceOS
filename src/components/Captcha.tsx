'use client';
import { useEffect, useRef, useState } from 'react';
import { uiLang } from '@/lib/tx';

// Cloudflare Turnstile (bot protection). The site key is public; the secret key lives only in Supabase.
// With no key defined nothing is shown and sign-in works without verification.
// The imeceos.app site key is used only on that domain; set NEXT_PUBLIC_TURNSTILE_SITE_KEY on your own install.
export function useCaptchaKey() {
  const [key, setKey] = useState(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '');
  useEffect(() => { if (!key && /(^|\.)imeceos\.app$/.test(window.location.hostname)) setKey('0x4AAAAAAGtSOT8TCcTRWdTd'); }, [key]);
  return key;
}

declare global { interface Window { turnstile?: any; onTurnstileLoad?: () => void } }

export default function Captcha({ onToken, compact = false, lang = uiLang() }: { onToken: (t: string | undefined) => void; compact?: boolean; lang?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const key = useCaptchaKey();
  useEffect(() => {
    if (!key || !box.current) return;
    let id: string | undefined;
    const draw = () => {
      if (!box.current || !window.turnstile) return;
      id = window.turnstile.render(box.current, {
        sitekey: key, theme: 'dark', size: compact ? 'compact' : 'flexible', language: lang,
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
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!key) return null;
  return <div ref={box} className="min-h-[65px]" />;
}
