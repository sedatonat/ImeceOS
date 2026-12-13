'use client';
import { useEffect, useRef, useState } from 'react';
import Captcha, { useCaptchaKey } from './Captcha';
import { createClient } from '@/lib/supabase/client';
import { CONSENTS } from '@/app/gizlilik/metin';

type Mode = 'signIn' | 'signUp';

const AppleIcon = () => (
  <svg viewBox="0 0 14 17" width="13" height="16" aria-hidden="true">
    <path fill="currentColor" d="M11.6 9c0-1.9 1.6-2.8 1.6-2.9-.9-1.3-2.2-1.4-2.7-1.5-1.1-.1-2.2.7-2.8.7s-1.5-.7-2.4-.6C4 4.7 2.9 5.4 2.3 6.5 1 8.8 2 12.2 3.3 14c.6.9 1.3 1.9 2.3 1.9.9 0 1.3-.6 2.4-.6s1.4.6 2.4.6 1.6-.9 2.2-1.8c.7-1 1-2 1-2.1-.1 0-2-.8-2-3ZM9.8 3.4c.5-.6.8-1.4.7-2.3-.7 0-1.6.5-2.1 1.1-.5.5-.9 1.4-.8 2.2.8.1 1.7-.4 2.2-1Z" />
  </svg>
);
const GitHubIcon = () => (
  <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
    <path fill="currentColor" d="M8 0C3.6 0 0 3.6 0 8c0 3.5 2.3 6.5 5.5 7.6.4.1.5-.2.5-.4v-1.5c-2.2.5-2.7-1-2.7-1-.4-.9-.9-1.2-.9-1.2-.7-.5.1-.5.1-.5.8.1 1.2.8 1.2.8.7 1.3 1.9.9 2.3.7.1-.5.3-.9.5-1.1-1.8-.2-3.6-.9-3.6-4 0-.9.3-1.6.8-2.1-.1-.2-.4-1 .1-2.1 0 0 .7-.2 2.2.8.6-.2 1.3-.3 2-.3s1.4.1 2 .3c1.5-1 2.2-.8 2.2-.8.4 1.1.2 1.9.1 2.1.5.6.8 1.3.8 2.1 0 3.1-1.9 3.7-3.6 3.9.3.3.5.8.5 1.5v2.2c0 .2.1.5.6.4C13.7 14.5 16 11.5 16 8c0-4.4-3.6-8-8-8Z" />
  </svg>
);
const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" width="15" height="15" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5Z" />
    <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.5 5.8c4.4-4 6.8-10 6.8-17.2Z" />
    <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6.1Z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.2 0-11.5-4.2-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48Z" />
  </svg>
);

export default function AuthSheet({ open, initialMode, onClose, lang }: { open: boolean; initialMode: Mode; onClose: () => void; lang: 'tr' | 'en' }) {
  const L = (tr: string, en: string) => (lang === 'en' ? en : tr);
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [company, setCompany] = useState('');
  const [note, setNote] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [kvkk, setKvkk] = useState(false);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [captcha, setCaptcha] = useState<string | undefined>();
  const captchaKey = useCaptchaKey();
  const needCaptcha = () => (captchaKey && !captcha ? (setError(L('Lütfen "insan olduğunuzu doğrulayın" kutusunu tamamlayın.', 'Please complete the "verify you are human" box.')), true) : false);
  const consentMissing = mode === 'signUp' && !(kvkk && terms);
  // Apple düğmesi yalnız Supabase'de Apple sağlayıcısı açıksa görünür.
  const [apple, setApple] = useState(false);
  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '' } })
      .then((r) => r.json()).then((x) => setApple(!!x?.external?.apple)).catch(() => {});
  }, []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setMode(initialMode);
      setError(null);
      setNotice(null);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open, initialMode]);

  // ?next=/q/<kod> gibi dönüş adresi varsa girişten sonra oraya gidilir (sahada okutulan QR).
  const nextPath = () => { const n = new URLSearchParams(window.location.search).get('next'); return n && n.startsWith('/') && !n.startsWith('//') ? n : '/app'; };
  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath())}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    // Girişte e-posta yerine kullanıcı adı da yazılabilir (ör. ziyaretçi hesabı): ad@imeceos.invalid olarak aranır.
    const login = email.includes('@') ? email.trim() : `${email.trim().toLocaleLowerCase('tr-TR')}@imeceos.invalid`;
    if ((mode === 'signUp' && !email.includes('@')) || !email.trim() || password.length < 8) return setError(mode === 'signUp' ? L('Geçerli bir e-posta ve en az 8 karakterli şifre girin.', 'Enter a valid email and a password of at least 8 characters.') : L('E-posta ya da kullanıcı adı ve en az 8 karakterli şifre girin.', 'Enter your email or username and a password of at least 8 characters.'));
    if (mode === 'signUp' && (!first.trim() || !last.trim())) return setError(L('Ad ve soyad gerekli.', 'First and last name are required.'));
    if (consentMissing) return setError(L('Kayıt için iki onay kutusunu da işaretleyin.', 'Tick both consent boxes to sign up.'));
    if (needCaptcha()) return;
    setBusy(true);
    const supabase = createClient();
    try {
      if (mode === 'signUp') {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: redirectTo(),
            captchaToken: captcha,
            // İki onay kutusu: kayıtla birlikte veritabanına (core_consents) sürümüyle yazılır; IP tutulmaz.
            data: { first_name: first.trim(), last_name: last.trim(), company: company.trim(), note: note.trim(), consents: CONSENTS },
          },
        });
        if (error) throw error;
        setNotice(L('Kaydınız alındı. E-postanıza gelen bağlantıyla adresinizi doğrulayın; ardından hesabınız admin onayına düşer.', 'Your sign-up was received. Confirm your address with the link in your email; an admin then approves the account.'));
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: login, password, options: { captchaToken: captcha } });
        if (error) throw error;
        window.location.href = nextPath();
      }
    } catch (err) {
      setError(translate(err instanceof Error ? err.message : String(err), lang));
    } finally {
      setBusy(false);
    }
  }

  async function provider(name: 'apple' | 'google' | 'github') {
    if (consentMissing) return setError(L('Kayıt için iki onay kutusunu da işaretleyin.', 'Tick both consent boxes to sign up.'));
    setBusy(true);
    setError(null);
    // Sağlayıcı Supabase'de açık değilse yönlendirmeden önce söyle (ham JSON hata sayfası görünmesin)
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key ?? '' } });
      const settings = await res.json();
      if (!settings?.external?.[name]) {
        setError(L(`${({ apple: 'Apple', google: 'Google', github: 'GitHub' } as const)[name]} ile giriş henüz açılmadı. Şimdilik e-posta ve şifreyle kayıt olun.`, `Sign-in with ${name} is not enabled yet. Use email and password for now.`));
        setBusy(false);
        return;
      }
    } catch {
      /* ayar okunamazsa yine de dene */
    }
    const { error } = await createClient().auth.signInWithOAuth({ provider: name, options: { redirectTo: redirectTo() + (mode === 'signUp' ? '&onay=1' : '') } });
    if (error) {
      setError(
        error.message.includes('not enabled')
          ? L(`${({ apple: 'Apple', google: 'Google', github: 'GitHub' } as const)[name]} ile giriş henüz açılmadı. Şimdilik e-posta ile devam edin.`, `Sign-in with ${name} is not enabled yet. Use email for now.`)
          : translate(error.message, lang),
      );
      setBusy(false);
    }
  }

  async function forgot() {
    if (!email.includes('@')) return setError(L('Önce e-posta adresinizi yazın.', 'Type your email address first.'));
    setBusy(true);
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      captchaToken: captcha,
      redirectTo: `${window.location.origin}/auth/callback?next=/app/hesap`,
    });
    setBusy(false);
    if (error) setError(translate(error.message, lang));
    else setNotice(L('Şifre sıfırlama bağlantısı e-postanıza gönderildi.', 'A password reset link was sent to your email.'));
  }

  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(440px,94vw)] rounded-2xl border border-border bg-surface p-0 text-ink backdrop:bg-black/70"
    >
      <form onSubmit={submit} className="p-7">
        <p className="font-mono text-[18px] tracking-[0.18em] text-gold">ImeceOS</p>
        <p className="mt-1 text-sm text-muted">{mode === 'signIn' ? L('Hesabınıza giriş yapın', 'Sign in to your account') : L('Yeni hesap oluşturun', 'Create a new account')}</p>
        <p className="mt-1 text-[12px] text-muted/80">{L('Hesaplar admin onayıyla açılır. Denemek için hesap açmadan gözatabilirsiniz.', 'Accounts are opened after admin approval. To try it, browse without an account.')}</p>

        <div className="mt-5 grid gap-2">
          {apple && (
            <button type="button" disabled={busy || consentMissing} onClick={() => provider('apple')}
              className="btn w-full rounded-lg border border-white/15 bg-black text-white hover:bg-black/70">
              <AppleIcon /> {mode === 'signIn' ? L('Apple ile giriş yap', 'Sign in with Apple') : L('Apple ile kayıt ol', 'Sign up with Apple')}
            </button>)}
          <button type="button" disabled={busy || consentMissing} onClick={() => provider('google')}
            className="btn w-full rounded-lg border border-border bg-white text-[#1f1f1f] hover:bg-white/90">
            <GoogleIcon /> {mode === 'signIn' ? L('Google ile giriş yap', 'Sign in with Google') : L('Google ile kayıt ol', 'Sign up with Google')}
          </button>
          <button type="button" disabled={busy || consentMissing} onClick={() => provider('github')}
            className="btn w-full rounded-lg border border-white/15 bg-[#24292f] text-white hover:bg-[#24292f]/85">
            <GitHubIcon /> {mode === 'signIn' ? L('GitHub ile giriş yap', 'Sign in with GitHub') : L('GitHub ile kayıt ol', 'Sign up with GitHub')}
          </button>
          {mode === 'signIn' && (
            <a href={`/auth/ziyaretci${captcha ? `?t=${encodeURIComponent(captcha)}` : ''}`} onClick={(e) => { if (needCaptcha()) e.preventDefault(); }} className="btn w-full rounded-lg border border-gold/60 text-gold hover:bg-gold/10">{L('Hesap açmadan gözat', 'Browse without an account')} →</a>)}
          {mode === 'signIn' && <p className="text-[11px] text-muted">{L('Ziyaretçiler ve GitHub ile girenler her şeyi görür, veri ekleyemez.', 'Visitors and GitHub sign-ins can see everything but cannot add data.')}</p>}
        </div>
        <div className="my-4 flex items-center gap-3 text-[11px] text-muted"><i className="h-px flex-1 bg-border" />{L('veya e-posta ile', 'or with email')}<i className="h-px flex-1 bg-border" /></div>

        {mode === 'signUp' && (
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="first">{L('Ad', 'First name')}</label><input id="first" className="input" autoComplete="given-name" value={first} onChange={(e) => setFirst(e.target.value)} /></div>
            <div><label className="label" htmlFor="last">{L('Soyad', 'Last name')}</label><input id="last" className="input" autoComplete="family-name" value={last} onChange={(e) => setLast(e.target.value)} /></div>
            <div className="col-span-2"><label className="label" htmlFor="company">{L('Firma (isteğe bağlı)', 'Company (optional)')}</label><input id="company" className="input" autoComplete="organization" value={company} onChange={(e) => setCompany(e.target.value)} /></div>
          </div>
        )}
        <div className="mt-3"><label className="label" htmlFor="email">{mode === 'signUp' ? L('E-posta', 'Email') : L('E-posta ya da kullanıcı adı', 'Email or username')}</label><input id="email" type={mode === 'signUp' ? 'email' : 'text'} autoCapitalize="none" className="input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="mt-3"><label className="label" htmlFor="password">{L('Şifre', 'Password')}</label><input id="password" type="password" className="input" autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        {mode === 'signUp' && (
          <div className="mt-3"><label className="label" htmlFor="note">{L('Admin’e not (isteğe bağlı)', 'Note to admin (optional)')}</label><textarea id="note" rows={2} className="input" placeholder={L('Hangi proje / departman için erişim istiyorsunuz?', 'Which project / department do you need access to?')} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        )}
        <div className="mt-3"><Captcha onToken={setCaptcha} lang={lang} /></div>
        {mode === 'signIn' && (
          <button type="button" onClick={forgot} disabled={busy} className="mt-2 text-[12px] text-muted underline-offset-2 hover:text-gold hover:underline">{L('Şifremi unuttum', 'Forgot password')}</button>
        )}
        {mode === 'signUp' && (
          <div className="mt-3 space-y-1.5 text-[12px] text-muted">
            <label className="flex items-start gap-2"><input type="checkbox" checked={kvkk} onChange={(e) => setKvkk(e.target.checked)} className="mt-0.5 accent-[#c9a227]" /><span>{lang === 'en' ? <>I have read the <a href="/gizlilik" target="_blank" className="underline">privacy notice (in Turkish)</a>.</> : <><a href="/gizlilik" target="_blank" className="underline">KVKK aydınlatma metnini</a> okudum.</>}</span></label>
            <label className="flex items-start gap-2"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5 accent-[#c9a227]" /><span>{L('Hesabımın admin onayıyla açılacağını ve kayıtların denetim izine yazılacağını kabul ediyorum.', 'I accept that my account is opened after admin approval and that records are written to the audit trail.')}</span></label>
          </div>
        )}
        {notice && <p className="mt-3 rounded-lg border border-ok/40 bg-ok/10 p-2 text-[12px] text-ok">{notice}</p>}
        {error && <p className="mt-3 rounded-lg border border-danger/40 bg-danger/10 p-2 text-[12px] text-danger">{error}</p>}

        <div className="mt-5 flex gap-2">
          <button type="submit" disabled={busy} className="btn-gold flex-1">{mode === 'signIn' ? L('Giriş yap', 'Sign in') : L('Kayıt ol', 'Sign up')}</button>
          <button type="button" onClick={onClose} className="btn-ghost">{L('Kapat', 'Close')}</button>
        </div>
      </form>
    </dialog>
  );
}

function translate(m: string, lang: 'tr' | 'en') {
  const L = (tr: string, en: string) => (lang === 'en' ? en : tr);
  if (/Invalid login credentials/i.test(m)) return L('E-posta ya da şifre hatalı.', 'Wrong email or password.');
  if (/Email not confirmed/i.test(m)) return L('E-posta adresiniz henüz doğrulanmadı. Gelen kutunuzu kontrol edin.', 'Your email is not confirmed yet. Check your inbox.');
  if (/already registered/i.test(m)) return L('Bu e-posta ile zaten bir hesap var. Giriş yapın.', 'An account with this email already exists. Sign in.');
  if (/rate limit/i.test(m)) return L('Çok sık deneme yapıldı. Birkaç dakika sonra tekrar deneyin.', 'Too many attempts. Try again in a few minutes.');
  return m;
}
