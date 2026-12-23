'use client';
import { useEffect, useRef, useState } from 'react';
import { tx } from '@/lib/tx';

type Read = (c: HTMLCanvasElement) => string | null;
let reader: Promise<Read> | null = null;
/** Reads QR and barcodes in every browser, iPhone and iPad included, and without a connection once loaded. */
export const loadReader = () => (reader ??= import('@zxing/library').then((z) => {
  const r = new z.MultiFormatReader();
  const F = z.BarcodeFormat;
  r.setHints(new Map<any, any>([[z.DecodeHintType.POSSIBLE_FORMATS, [F.QR_CODE, F.DATA_MATRIX, F.CODE_128, F.CODE_39, F.EAN_13, F.EAN_8, F.UPC_A, F.ITF]], [z.DecodeHintType.TRY_HARDER, true]]));
  return (c: HTMLCanvasElement) => { try { return r.decodeWithState(new z.BinaryBitmap(new z.HybridBinarizer(new z.HTMLCanvasElementLuminanceSource(c)))).getText(); } catch { return null; } };
}).catch((e) => { reader = null; throw e; }));

/** Camera view; `onCode` is called once with the text of the first code read. */
export default function CodeScanner({ onCode, square = false }: { onCode: (text: string) => void; square?: boolean }) {
  const vid = useRef<HTMLVideoElement>(null), done = useRef(onCode);
  done.current = onCode;
  const [state, setState] = useState<'idle' | 'on' | 'denied'>('idle');
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false, timer: ReturnType<typeof setTimeout>;
    (async () => {
      try {
        const [read, cam] = await Promise.all([loadReader(), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })]);
        stream = cam;
        if (stop || !vid.current) return cam.getTracks().forEach((t) => t.stop());
        vid.current.srcObject = cam; await vid.current.play(); setState('on');
        const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
        const tick = () => {
          const v = vid.current;
          if (stop || !v) return;
          if (v.videoWidth) {
            const k = Math.min(1, 1000 / v.videoWidth); c.width = v.videoWidth * k; c.height = v.videoHeight * k;
            g.drawImage(v, 0, 0, c.width, c.height);
            const text = read(c);
            if (text) { stop = true; navigator.vibrate?.(60); return done.current(text); }
          }
          timer = setTimeout(tick, 200);
        };
        tick();
      } catch { if (!stop) setState('denied'); }
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <div className={`relative mx-auto w-full overflow-hidden rounded-2xl bg-black ${square ? 'aspect-square max-w-sm' : 'aspect-[4/3]'}`}>
      <video ref={vid} muted playsInline className="h-full w-full object-cover" />
      <div aria-hidden className="pointer-events-none absolute inset-8 rounded-xl border-4 border-gold/80" />
      {state !== 'on' && <p role="status" className="absolute inset-0 flex items-center justify-center p-6 text-center text-[14px] text-white/90">
        {state === 'idle' ? tx('Opening camera…') : tx('The camera could not be opened. Allow it in browser settings or type the code below.')}</p>}
    </div>
  );
}
