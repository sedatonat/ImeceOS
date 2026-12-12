'use client';
import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, X } from 'lucide-react';

/**
 * Ortak başarı bandı: sunucu eylemi `ok('…')` (src/lib/fail.ts) ile `?ok=` taşıyarak döndüğünde kabukta görünür.
 * Bu modüller `ok` değerini kendi ekranlarında (kod olarak) gösteriyor; çift bant çıkmasın diye atlanır.
 * Onlar da ortak banda geçtikçe listeden çıkarılır.
 */
const OWN = ['/app/tasks', '/app/dcc', '/app/qaqc', '/app/equipment', '/app/lojistik/cihazlar', '/app/ekipler', '/app/saha/ncr/qr'];

export default function OkBanner() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const msg = sp.get('ok');
  const own = OWN.some((p) => path === p || path.startsWith(p + '/'));
  const close = () => { const p = new URLSearchParams(sp.toString()); p.delete('ok'); router.replace(p.toString() ? `${path}?${p}` : path, { scroll: false }); };
  // Bant 8 saniye sonra kendiliğinden kapanır (adres temizlenir; yenileyince yeniden çıkmaz).
  useEffect(() => {
    if (!msg || own) return;
    const t = window.setTimeout(close, 8000);
    return () => window.clearTimeout(t);
  }, [msg, own]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!msg || own) return null;
  return (
    <div role="status" aria-live="polite" className="sticky top-0 z-30 flex items-start gap-3 border-b border-ok/50 bg-ok/15 px-4 py-3 text-sm sm:px-6">
      <CheckCircle2 size={17} aria-hidden className="mt-0.5 shrink-0 text-ok" />
      <span className="flex-1 text-ink">{msg}</span>
      <button type="button" onClick={close} aria-label="Bilgi mesajını kapat" className="rounded p-1 text-muted hover:text-ink"><X size={16} aria-hidden /></button>
    </div>
  );
}
