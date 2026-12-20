'use client';
import { useEffect, useState } from 'react';
import Captcha, { useCaptchaKey } from './Captcha';
import AuthSheet from './AuthSheet';
import Logo from './Logo';
import { FABRIKA, VINC } from './santiyeSvg';
import './santiye.css';
import { tx } from '@/lib/tx';

export default function Landing({ error, lang }: { error?: string; lang: 'tr' | 'en' }) {
  const other = lang === 'en' ? 'tr' : 'en';
  const [sheet, setSheet] = useState<null | 'signIn' | 'signUp'>(null);
  const [captcha, setCaptcha] = useState<string | undefined>();
  const captchaKey = useCaptchaKey();
  // A signed-out user arriving from a QR code gets the sign-in sheet at once and returns to the QR page afterwards.
  useEffect(() => { if (new URLSearchParams(window.location.search).get('next')) setSheet('signIn'); }, []);
  return (
    <main lang={lang} className="santiye">
      <svg width="0" height="0" className="absolute" aria-hidden="true"><defs><linearGradient id="gunes" x1="0" y1="0" x2=".34" y2="1"><stop offset="0" stopColor="#ff9a66" /><stop offset="1" stopColor="#f05c1c" /></linearGradient></defs></svg>
      <header className="ust">
        <nav><a href="https://github.com/sedatonat/ImeceOS" target="_blank" rel="noreferrer">GitHub</a><a href="/privacy">{tx('Privacy')}</a><a href={`/api/lang?l=${other}`} lang={other} aria-label={other === 'tr' ? 'Türkçe' : 'English'} className="dil">{other.toUpperCase()}</a></nav>
      </header>

      <section className="soz">
        <h1 aria-label="İmeceOS"><span className="nokta">I<Logo /></span>{'mece'}<span className="os">{'os'}</span></h1>
        <p>{tx('Open-source ERP for construction and EPC companies.')}</p>
        {error && <p role="alert">{tx('Sign-in could not be completed. Please try again.')}</p>}
        <div className="tus">
          <a href={`/auth/visitor${captcha ? `?t=${encodeURIComponent(captcha)}` : ''}`} aria-disabled={!!captchaKey && !captcha} onClick={(e) => { if (captchaKey && !captcha) e.preventDefault(); }} className="b1">{tx('Browse without an account')}</a>
          <button onClick={() => setSheet('signIn')} className="b2">{tx('Sign in')}</button>
        </div>
        {captchaKey && <div className="mt-3 w-[300px] max-w-full"><Captcha onToken={setCaptcha} lang={lang} /></div>}
      </section>

      <div className="contents" dangerouslySetInnerHTML={{ __html: VINC.replace('>Shipment</text>', () => `>${tx('Shipment')}</text>`) + FABRIKA }} />
      <ol className="serit">{[tx('Requisition'), tx('Quote'), tx('Order'), tx('Shipment'), tx('Warehouse'), tx('Progress payment')].map((x) => <li key={x}>{x}</li>)}</ol>

      <AuthSheet lang={lang} open={sheet !== null} initialMode={sheet ?? 'signIn'} onClose={() => setSheet(null)} />
    </main>
  );
}
