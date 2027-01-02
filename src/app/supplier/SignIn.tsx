'use client';
import { useEffect, useRef, useState } from 'react';
import { MailCheck } from 'lucide-react';
import Captcha, { useCaptchaKey } from '@/components/Captcha';
import { CONSENTS } from '@/app/privacy/metin';
import { createClient } from '@/lib/supabase/client';
import { tx } from '@/lib/tx';

/** Sign-in with a code sent by e-mail: no password to keep. The answer is the same whether a firm knows the address or not. */
export default function SignIn({ email: given = '', next = '/supplier' }: { email?: string; next?: string }) {
  const [email, setEmail] = useState(given), [code, setCode] = useState(''), [sent, setSent] = useState(0), [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [captcha, setCaptcha] = useState<string>();
  const box = useRef<HTMLInputElement>(null), key = useCaptchaKey(), wait = Math.max(0, Math.ceil((sent + 60_000 - now) / 1000));
  useEffect(() => { if (!sent) return; setNow(Date.now()); box.current?.focus(); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [sent]);

  const say = (m: string) => setError(/rate|seconds|too many/i.test(m) ? tx('A code was sent a moment ago. Wait a minute and try again.') : /expired|invalid|otp/i.test(m) ? tx('This code is wrong or too old. Check it, or ask for a new one.') : tx('That did not work. Check your connection and try again.'));
  async function send(e?: React.FormEvent) {
    e?.preventDefault(); setError(null);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError(tx('Enter a valid e-mail address'));
    if (key && !captcha) return setError(tx('Please complete the "verify you are human" box.'));
    setBusy(true);
    const { error: bad } = await createClient().auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true, captchaToken: captcha, emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`, data: { portal: 'supplier', consents: CONSENTS } } });
    setBusy(false);
    if (bad) say(bad.message); else { setCode(''); setSent(Date.now()); }
  }
  async function enter(token: string) {
    setError(null); setBusy(true);
    const { error: bad } = await createClient().auth.verifyOtp({ email: email.trim().toLowerCase(), token, type: 'email' });
    if (bad) { setBusy(false); say(bad.message); box.current?.select(); } else window.location.assign(next);
  }

  if (sent) return (
    <form onSubmit={(e) => { e.preventDefault(); if (code.length >= 6) void enter(code); }} className="space-y-4">
      <p className="flex gap-3 rounded-lg bg-surface-2 p-3"><MailCheck size={20} aria-hidden className="mt-0.5 shrink-0" /><span>{tx('We sent a code to {email}. Type it here, or press the link in the e-mail.', { email: email.trim() })}</span></p>
      <div><label className="label" htmlFor="code">{tx('Code from the e-mail')}</label>
        <input ref={box} id="code" className="input h-14 text-center text-[26px] font-semibold tabular-nums tracking-[0.3em]" data-code inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code}
          onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setCode(v); if (v.length === 6 && !busy) void enter(v); }} /></div>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <button className="btn-gold min-h-[46px] w-full" disabled={busy || code.length < 6}>{busy ? tx('Checking…') : tx('Sign in')}</button>
      <div className="flex flex-wrap justify-between gap-3 text-[13px]">
        {!given && <button type="button" className="underline" onClick={() => { setSent(0); setError(null); }}>{tx('Another address')}</button>}
        <button type="button" className="underline disabled:no-underline disabled:opacity-60" disabled={busy || wait > 0} onClick={() => void send()}>{wait ? tx('New code in {n} s', { n: wait }) : tx('Send a new code')}</button>
      </div>
    </form>);
  return (
    <form onSubmit={send} className="space-y-4">
      <div><label className="label" htmlFor="email">{tx('E-mail address of your firm')}</label>
        <input id="email" type="email" className="input h-12 text-[16px]" autoComplete="email" required readOnly={!!given} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <Captcha onToken={setCaptcha} />
      {error && <p role="alert" className="text-danger">{error}</p>}
      <button className="btn-gold min-h-[46px] w-full" disabled={busy}>{busy ? tx('Sending…') : tx('Send me a code')}</button>
      <p className="text-[12px] text-muted">{tx('No password is needed. By signing in you accept the')} <a href="/privacy" className="underline">{tx('privacy notice and terms of use')}</a>.</p>
    </form>);
}
