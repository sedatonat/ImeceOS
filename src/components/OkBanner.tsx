'use client';
import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, X } from 'lucide-react';
import { tx } from '@/lib/tx';

/**
 * Shared success banner: shown in the shell when a server action returns with `?ok=` via `ok('…')` (src/lib/fail.ts).
 * These modules show the `ok` value (as a code) on their own screens; they are skipped to avoid a double banner.
 * Remove them from the list as they move to the shared banner.
 */
const OWN = ['/app/tasks', '/app/dcc', '/app/qaqc', '/app/equipment', '/app/tracking/devices', '/app/teams', '/app/site/ncr/qr'];
/** Newer pages inside those modules that rely on this banner. */
const SHARED = ['/app/dcc/prints', '/app/qaqc/welds', '/app/equipment/rental-invoices', '/app/tasks/workload'];

export default function OkBanner() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const msg = sp.get('ok');
  const own = OWN.some((p) => path === p || path.startsWith(p + '/')) && !SHARED.includes(path);
  const close = () => { const p = new URLSearchParams(sp.toString()); p.delete('ok'); router.replace(p.toString() ? `${path}?${p}` : path, { scroll: false }); };
  // The banner closes itself after 8 seconds (the address is cleaned; a reload does not bring it back).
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
      <button type="button" onClick={close} aria-label={tx('Close message')} className="rounded p-1 text-muted hover:text-ink"><X size={16} aria-hidden /></button>
    </div>
  );
}
