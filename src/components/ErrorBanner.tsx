'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export default function ErrorBanner() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const msg = sp.get('hata');
  if (!msg) return null;
  const close = () => { const p = new URLSearchParams(sp.toString()); p.delete('hata'); router.replace(p.toString() ? `${path}?${p}` : path, { scroll: false }); };
  return (
    <div role="alert" className="sticky top-0 z-30 flex items-start gap-3 border-b border-danger/50 bg-danger/15 px-6 py-3 text-sm text-danger">
      <span className="font-semibold">İşlem yapılmadı:</span><span className="flex-1 text-ink">{msg}</span>
      <button onClick={close} className="text-muted hover:text-ink">✕</button>
    </div>
  );
}
