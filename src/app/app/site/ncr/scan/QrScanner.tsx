'use client';
import { tx } from '@/lib/tx';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

/** The location QR contains the address "/app/site/ncr/loc/<token>".
 *  The phone's own camera opens this page directly when it reads it; here the browser's built-in QR reader (BarcodeDetector) is also used.
 *  In unsupported browsers (e.g. old iOS Safari) the code is typed by hand or scanned with the phone camera. */
export default function QrScanner() {
  const router = useRouter();
  const vid = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'idle' | 'on' | 'none' | 'denied'>('idle');
  useEffect(() => {
    const BD = (window as any).BarcodeDetector;
    if (!BD) { setState('none'); return; }
    let stream: MediaStream | null = null, stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!vid.current) return;
        vid.current.srcObject = stream; await vid.current.play(); setState('on');
        const det = new BD({ formats: ['qr_code'] });
        const tick = async () => {
          if (stop || !vid.current) return;
          try {
            const codes = await det.detect(vid.current);
            const raw: string | undefined = codes?.[0]?.rawValue;
            if (raw) {
              const m = raw.match(/\/lok\/([\w-]+)/) ?? raw.match(/^SOPS\|LOC:([\w-]+)/) ?? raw.match(/^([a-f0-9]{16})$/);
              if (m) { stop = true; router.push(`/app/site/ncr/loc/${m[1]}`); return; }
            }
          } catch {}
          setTimeout(tick, 250);
        };
        tick();
      } catch { setState('denied'); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [router]);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-3xl bg-black">
      <video ref={vid} muted playsInline className="h-full w-full object-cover" />
      <div aria-hidden className="pointer-events-none absolute inset-10 rounded-2xl border-4 border-gold/80" />
      {state !== 'on' && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-[14px] text-white/90">
          {state === 'idle' && tx('Opening camera…')}
          {state === 'none' && tx('This browser does not support QR reading. Scan the label with the phone\'s camera app or type the code below.')}
          {state === 'denied' && tx('Camera permission denied. Allow it in browser settings or type the code below.')}
        </div>
      )}
    </div>
  );
}
