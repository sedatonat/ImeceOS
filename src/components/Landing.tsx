'use client';
import { useEffect, useState } from 'react';
import Captcha, { useCaptchaKey } from './Captcha';
import AuthSheet from './AuthSheet';
import { FABRIKA, VINC } from './santiyeSvg';
import './santiye.css';

export default function Landing({ error }: { error?: string }) {
  const [sheet, setSheet] = useState<null | 'signIn' | 'signUp'>(null);
  const [captcha, setCaptcha] = useState<string | undefined>();
  const captchaKey = useCaptchaKey();
  // QR'dan gelen ve oturumu olmayan kullanıcıya giriş hemen açılır; girişten sonra QR sayfasına döner.
  useEffect(() => { if (new URLSearchParams(window.location.search).get('next')) setSheet('signIn'); }, []);
  return (
    <main className="santiye">
      <header className="ust">
        <svg className="logo" width="40" height="40" viewBox="0 0 100 100" aria-hidden="true">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <g key={a} transform={`rotate(${a} 50 50)`}><circle cx="50" cy="9" r="8" /><path d="M43 21H57L54 37Q50 41 46 37Z" /></g>
          ))}
        </svg>
        <b>ImeceOS</b>
        <nav><span className="hidden sm:inline">Açık ve ücretsiz</span><a href="https://github.com/sedatonat/ImeceOS" target="_blank" rel="noreferrer">GitHub</a><a href="/gizlilik">Gizlilik ve KVKK</a></nav>
      </header>

      <section className="soz">
        <h1>İmece</h1>
        <p>İnşaat ve EPC firmaları için açık kaynak ERP.</p>
        {error && <p role="alert">Giriş tamamlanamadı. Lütfen tekrar deneyin.</p>}
        <div className="tus">
          <a href={`/auth/ziyaretci${captcha ? `?t=${encodeURIComponent(captcha)}` : ''}`} aria-disabled={!!captchaKey && !captcha} onClick={(e) => { if (captchaKey && !captcha) e.preventDefault(); }} className="b1">Hesap açmadan gözat</a>
          <button onClick={() => setSheet('signIn')} className="b2">Giriş yap</button>
        </div>
        {captchaKey && <div className="mt-3 w-[300px] max-w-full"><Captcha onToken={setCaptcha} /></div>}
      </section>

      <div className="contents" dangerouslySetInnerHTML={{ __html: VINC + FABRIKA }} />
      <ol className="serit">{['Talep', 'Teklif', 'Sipariş', 'Sevkiyat', 'Ambar', 'Hakediş'].map((x) => <li key={x}>{x}</li>)}</ol>

      <AuthSheet open={sheet !== null} initialMode={sheet ?? 'signIn'} onClose={() => setSheet(null)} />
    </main>
  );
}
