import { tx } from '@/lib/tx';
import Link from 'next/link';

// 3D warehouse · map · designer · expiry report. Opening it with "Full screen" is recommended on phones.
export default function Ambar3D() {
  return (
    <div className="flex h-screen flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-6 py-3">
        <div>
          <p className="kicker">{tx('Warehouse · 3D, map and designer')}</p>
          <p className="text-[12px] text-muted">{tx('Sample data: 10 warehouse designs. Location standard SITE-WH-ZN-AA-RR-LL-BB.')}</p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/app/warehouse" className="text-[12px] text-muted">← {tx('Warehouse')}</Link>
          <a href="/api/warehouse3d" className="btn-ghost">{tx('Open full screen')} ↗</a>
        </div>
      </div>
      <iframe src="/api/warehouse3d#harita" className="dim-soft w-full flex-1 bg-white" title={tx('ImeceOS 3D warehouse')} allow="fullscreen; clipboard-write" />
    </div>
  );
}
