'use client';
import { useEffect, useState } from 'react';
import Captcha, { useCaptchaKey } from './Captcha';
import AuthSheet from './AuthSheet';

const features = [
  { icon: '◇', title: 'Talep ve onay', text: 'Her talep bir WPS düğümünden doğar; onay zinciri rol sırasıyla ilerler.', foot: 'MR-200-GEN-00001 · onayda' },
  { icon: '▢', title: 'Teklif ve ihale', text: 'RFQ, soru-cevap odası, teknik ve ticari değerlendirme ayrı kapılardan geçer.', foot: '3 teklifçi · TBE açık' },
  { icon: '△', title: 'Sipariş ve takip', text: 'Onaylı talepten sipariş; ödeme planı toplamı tutmadan onaya çıkmaz.', foot: 'PO · revizyon 1' },
  { icon: '○', title: 'Sevkiyat ve ambar', text: 'Sefer, parti, SCN; giriş, UOS&D, çıkış fişi ve transfer tek akışta.', foot: 'SCN · limanda' },
  { icon: '◎', title: 'Maliyet ve WPS', text: 'Taahhüt, fiili ve değer aynı WPS ağacında buluşur.', foot: '05.02 Tuğla duvar' },
];

export default function Landing({ error }: { error?: string }) {
  const [sheet, setSheet] = useState<null | 'signIn' | 'signUp'>(null);
  const [captcha, setCaptcha] = useState<string | undefined>();
  const captchaKey = useCaptchaKey();
  // QR'dan gelen ve oturumu olmayan kullanıcıya giriş hemen açılır; girişten sonra QR sayfasına döner.
  useEffect(() => { if (new URLSearchParams(window.location.search).get('next')) setSheet('signIn'); }, []);
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#0d0b08]">
      {/* Arka plandaki büyük, soluk işaret (hat yerine WPS ağacı) */}
      <svg aria-hidden="true" viewBox="0 0 400 400" className="pointer-events-none absolute -right-10 top-10 h-[620px] w-[620px] opacity-[0.07]">
        <g fill="none" stroke="#c9a227" strokeWidth="10" strokeLinecap="round">
          <path d="M200 60v80M200 140H90v80M200 140h110v80M200 140v80M90 220v70M310 220v70M200 220v70" />
          <circle cx="200" cy="50" r="18" /><circle cx="90" cy="300" r="14" /><circle cx="200" cy="300" r="14" /><circle cx="310" cy="300" r="14" />
        </g>
      </svg>

      <header className="relative z-10 flex items-center justify-end gap-2 px-6 pt-6 sm:px-10">
        <button onClick={() => setSheet('signIn')} className="btn-ghost h-10 rounded-full border-white/20 px-4 text-[13px]">Giriş</button>
      </header>

      <section className="relative z-10 mx-auto flex max-w-6xl flex-col px-6 pb-10 pt-24 sm:px-10 sm:pt-40">
        <p className="self-end font-mono text-[34px] tracking-[0.2em] text-gold sm:text-[44px]">ImeceOS</p>
        <h1 className="mt-6 font-serif text-[46px] leading-[1.05] text-[#f3ece2] sm:text-[64px]">
          Satın almayı <em className="text-[#e9dcc0]">WPS’ten</em> yönet.
        </h1>
        <p className="mt-4 font-serif text-[18px] italic text-[#b9ad98]">“Her talep bir iş paketinden doğar; her kuruş bir WPS düğümüne yazılır.”</p>
        <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#a8a29a]">Kurul kararı · Tur 1</p>
        {error && <p className="mt-4 max-w-md rounded-lg border border-danger/40 bg-danger/10 p-2 text-sm text-danger">Giriş tamamlanamadı. Lütfen tekrar deneyin.</p>}
        <div className="mt-8 flex flex-wrap gap-3">
          <button onClick={() => setSheet('signIn')} className="btn-gold h-12 px-7 text-[15px]">Giriş yap <span aria-hidden>→</span></button>
          <a href={`/auth/ziyaretci${captcha ? `?t=${encodeURIComponent(captcha)}` : ''}`} aria-disabled={!!captchaKey && !captcha} onClick={(e) => { if (captchaKey && !captcha) e.preventDefault(); }} className="btn h-12 aria-disabled:opacity-50 rounded-full border border-white/15 bg-gradient-to-b from-[#34343a] to-[#1d1d21] px-6 text-[15px] text-white shadow-[inset_0_1px_0_rgb(255_255_255/16%),0_3px_0_#08080a] hover:brightness-110">Hesap açmadan gözat <span aria-hidden>→</span></a>
        </div>
        {captchaKey && <div className="mt-3 max-w-xs"><Captcha onToken={setCaptcha} compact /></div>}

        <div className="mt-16 grid border-t border-white/10 sm:grid-cols-5">
          {features.map((f) => (
            <div key={f.title} className="flex flex-col border-b border-white/10 px-4 py-6 sm:border-b-0 sm:border-r last:border-r-0">
              <span className="text-[18px] text-gold">{f.icon}</span>
              <h3 className="mt-3 text-[15px] font-semibold text-[#f3ece2]">{f.title}</h3>
              <p className="mt-2 flex-1 text-[13px] leading-relaxed text-[#a8a29a]">{f.text}</p>
              <p className="mt-4 border-t border-dashed border-white/15 pt-3 text-[12px] text-[#d8cdb8]">{f.foot}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-[12px] text-[#a8a29a] sm:px-10">
          <span>© 2026 ImeceOS · imeceos.app</span>
          <span className="flex gap-5">
            <a href="/gizlilik" className="hover:text-gold">Gizlilik ve KVKK</a>
            <span>Hesaplar admin onayıyla açılır</span>
          </span>
        </div>
      </footer>

      <AuthSheet open={sheet !== null} initialMode={sheet ?? 'signIn'} onClose={() => setSheet(null)} />
    </main>
  );
}
